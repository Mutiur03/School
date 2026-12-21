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
const { ThrottlerModule } = await import('@nestjs/throttler');
const { NodeAdapter } = await import('@nestjs/platform-node');
const {
  ClientIpThrottlerGuard,
  LIMITS,
  Limit,
  LOOKUP_KEY_PREFIX,
  ThrottleStorage,
  throttlerOptions,
} = await import('./throttle.js');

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

  it('login and reset budgets live in Redis, so every process shares them', async () => {
    const { client, counts } = fakeRedis();
    for (const storage of [new ThrottleStorage(client), new ThrottleStorage(client)]) {
      await storage.increment('auth:1.2.3.4', 1000, 5, 0, 'auth');
      await storage.increment('passwordReset:1.2.3.4', 1000, 5, 0, 'passwordReset');
    }
    expect(Object.fromEntries(counts)).toEqual({
      'rl:auth:1.2.3.4': 2,
      'rl:password-reset:1.2.3.4': 2,
    });
  });

  it('falls back to this process when Redis fails', async () => {
    const storage = new ThrottleStorage({
      multi: () => {
        throw new Error('down');
      },
    } as any);
    (storage as any).log = { error: () => undefined };
    await storage.increment('auth:1.2.3.4', 60_000, 1, 0, 'auth');
    const res = await storage.increment('auth:1.2.3.4', 60_000, 1, 0, 'auth');
    expect(res).toMatchObject({ totalHits: 2, isBlocked: true });
  });

  it('other budgets stay in memory (Redis untouched)', async () => {
    const { client, counts } = fakeRedis();
    const storage = new ThrottleStorage(client);
    const res = await storage.increment('sms:1.2.3.4', 1000, 5, 0, 'sms');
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
  providers: [{ provide: APP_GUARD, useClass: ClientIpThrottlerGuard }],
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
