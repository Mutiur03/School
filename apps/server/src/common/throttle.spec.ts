import {
  Controller,
  Get,
  MiddlewareConsumer,
  Module,
  NestModule,
  Post,
  RequestMethod,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { getRlsContext } from '../config/rlsContextStore.js';
import { RequestLoggerMiddleware } from './middleware/request-logger.middleware.js';
import { RlsContextMiddleware } from './middleware/rls-context.middleware.js';

// Jest's ESM loader cannot `require()` @nestjs/common from CJS @nestjs/throttler while the static
// import graph is still linking; load both lazily (plain Node is fine).
const { ThrottlerGuard, ThrottlerModule } = await import('@nestjs/throttler');
const { NodeAdapter } = await import('@nestjs/platform-node');
const { LIMITS, Limit, LOOKUP_KEY_PREFIX, ThrottleStorage, throttlerOptions } =
  await import('./throttle.js');

// Fake ioredis MULTI: no Redis (runs in CI).
const fakeRedis = () => {
  const counts = new Map<string, number>();
  const ttl = new Map<string, number>();
  const client = {
    multi() {
      const ops: Array<() => [null, number]> = [];
      const chain = {
        incr(k: string) {
          ops.push(() => {
            counts.set(k, (counts.get(k) ?? 0) + 1);
            return [null, counts.get(k)!];
          });
          return chain;
        },
        pexpire(k: string, ms: number) {
          ops.push(() => {
            if (!ttl.has(k)) ttl.set(k, ms);
            return [null, 1];
          });
          return chain;
        },
        pttl(k: string) {
          ops.push(() => [null, ttl.get(k) ?? -1]);
          return chain;
        },
        exec: async () => ops.map((op) => op()),
      };
      return chain;
    },
  };
  return { client: client as any, counts, ttl };
};

describe('ThrottleStorage', () => {
  it('lookup budget lives in Redis under the prefix and blocks past the limit', async () => {
    const { client, counts, ttl } = fakeRedis();
    const storage = new ThrottleStorage(client);
    const { limit, ttl: windowMs } = LIMITS.lookup;
    let last = await storage.increment('lookup:1.2.3.4', windowMs, limit, 0, 'lookup');
    expect(last).toMatchObject({ totalHits: 1, isBlocked: false });
    for (let i = 1; i < limit; i++) {
      last = await storage.increment('lookup:1.2.3.4', windowMs, limit, 0, 'lookup');
    }
    expect(last.isBlocked).toBe(false);
    last = await storage.increment('lookup:1.2.3.4', windowMs, limit, 0, 'lookup');
    expect(last).toMatchObject({ totalHits: limit + 1, isBlocked: true });
    expect(counts.get(`${LOOKUP_KEY_PREFIX}1.2.3.4`)).toBe(limit + 1);
    expect(ttl.get(`${LOOKUP_KEY_PREFIX}1.2.3.4`)).toBe(windowMs);
  });

  it('other budgets stay in memory (Redis untouched)', async () => {
    const { client, counts } = fakeRedis();
    const storage = new ThrottleStorage(client);
    const res = await storage.increment('auth:1.2.3.4', 1000, 5, 0, 'auth');
    expect(res.totalHits).toBe(1);
    expect(counts.size).toBe(0);
  });
});

@Controller()
class DemoController {
  @Post('login')
  @Limit('auth')
  login() {
    return 'ok';
  }

  @Post('reset')
  @Limit('auth', 'passwordReset')
  reset() {
    return 'ok';
  }

  @Get('plain')
  plain() {
    return 'ok';
  }

  @Get('ctx')
  ctx() {
    return { rls: getRlsContext() };
  }
}

@Module({
  imports: [ThrottlerModule.forRoot(throttlerOptions(fakeRedis().client))],
  controllers: [DemoController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class DemoModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestLoggerMiddleware, RlsContextMiddleware)
      .forRoutes({ path: '{*splat}', method: RequestMethod.ALL });
  }
}

describe('throttling + middleware wiring', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [DemoModule] }).compile();
    app = mod.createNestApplication(new NodeAdapter());
    await app.init();
  });
  afterAll(() => app.close());

  it('Nest middleware runs on every route: RLS context is set in the handler', async () => {
    const res = await request(app.getHttpServer()).get('/ctx').expect(200);
    expect(res.body.rls).toMatchObject({ isSuperAdmin: false, inRlsTransaction: false });
  });

  it('only opted-in routes count against a named budget; the message is per budget', async () => {
    const http = app.getHttpServer();
    for (let i = 0; i < LIMITS.passwordReset.limit; i++) {
      await request(http).post('/reset').expect(201);
    }
    const blocked = await request(http).post('/reset').expect(429);
    expect(blocked.body.message).toBe(LIMITS.passwordReset.message);
    // plain routes are untouched
    await request(http).get('/plain').expect(200);
  });
});
