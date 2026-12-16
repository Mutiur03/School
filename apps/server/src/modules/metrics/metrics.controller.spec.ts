import { Controller, Get, Module, RequestMethod } from '@nestjs/common';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';

process.env.METRICS_TOKEN = 'test-metrics-token-123';

const { NodeAdapter } = await import('@nestjs/platform-node');
const { RequestLoggerMiddleware } =
  await import('../../common/middleware/request-logger.middleware.js');
const { MetricsModule } = await import('./metrics.module.js');
const { ResponseInterceptor } = await import('../../common/response.interceptor.js');

@Controller('ping')
class PingController {
  @Get()
  ping() {
    return { ok: true };
  }
}

// Same wiring as AppModule: the logger middleware on every route, so it feeds the histogram.
// ResponseInterceptor is global in the real app: /metrics must survive it as plain text.
@Module({
  imports: [MetricsModule],
  controllers: [PingController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: ResponseInterceptor }],
})
class TestModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestLoggerMiddleware)
      .forRoutes({ path: '{*splat}', method: RequestMethod.ALL });
  }
}

describe('GET /metrics', () => {
  let app: Awaited<ReturnType<typeof boot>>;
  const boot = async () => {
    const mod = await Test.createTestingModule({ imports: [TestModule] }).compile();
    const nest = mod.createNestApplication(new NodeAdapter());
    await nest.init();
    return nest;
  };

  beforeAll(async () => {
    app = await boot();
  });
  afterAll(async () => {
    await app.close();
  });

  it('rejects a missing or wrong bearer token', async () => {
    await request(app.getHttpServer()).get('/metrics').expect(401);
    await request(app.getHttpServer())
      .get('/metrics')
      .set('authorization', 'Bearer nope')
      .expect(401);
  });

  it('serves Prometheus text with a latency series per route pattern and tags the request id', async () => {
    const res = await request(app.getHttpServer()).get('/ping').expect(200);
    expect(res.headers['x-request-id']).toMatch(/^[\w-]{8,64}$/);

    const metrics = await request(app.getHttpServer())
      .get('/metrics')
      .set('authorization', 'Bearer test-metrics-token-123')
      .expect(200);
    expect(metrics.headers['content-type']).toContain('text/plain');
    expect(metrics.text.startsWith('{')).toBe(false); // not the {success,data} envelope
    expect(metrics.text).toMatch(
      /http_request_duration_seconds_count\{[^}]*route="\/ping"[^}]*status="200"\}/,
    );
    expect(metrics.text).toContain('nodejs_eventloop_lag_seconds');
  });
});
