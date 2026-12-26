import 'dotenv/config';
import 'reflect-metadata';
import compression from 'compression';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import { NodeAdapter, type NestNodeApplication } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';
import { LegacyErrorFilter } from './common/legacy-error.filter.js';
import { LiveReadsInterceptor } from './common/live-reads.interceptor.js';
import { ResponseInterceptor } from './common/response.interceptor.js';
import { securityHeaders } from './common/security-headers.js';
import { SentryRouteInterceptor } from './common/sentry-route.interceptor.js';
import { ActivityInterceptor } from './modules/activity/activity.interceptor.js';
import { corsOptions } from './cors.js';
import { resolveTrustProxy } from './trust-proxy.js';

process.env.TZ = 'Asia/Dhaka';
(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

/**
 * The whole HTTP stack. Plumbing here, then the global guards (rate limit → tenant →
 * subscription, `common/core.module.ts`), pipes, interceptor and error filter, then controllers.
 */
const create = async () => {
  // Nest straight on node:http (no Express). trustProxy: behind the Caddy proxy / load balancer in
  // production, required for rate-limit IP keys.
  const nest = await NestFactory.create<NestNodeApplication>(
    AppModule,
    new NodeAdapter({ trustProxy: resolveTrustProxy() }),
    {
      ...(process.env.NODE_ENV === 'test' && !process.env.TEST_LOGS
        ? { logger: ['error', 'warn'] as const }
        : {}),
    },
  );

  // The live WebSocket (modules/live) shares the node:http server.
  nest.useWebSocketAdapter(new WsAdapter(nest));
  nest.use(securityHeaders); // before CORS, so refused requests carry them too
  nest.enableCors(corsOptions);
  nest.use(compression());
  nest.useBodyParser('json', { limit: '10mb' });
  nest.useBodyParser('urlencoded', { limit: '10mb' });

  nest.setGlobalPrefix('api');
  nest.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  nest.useGlobalFilters(new LegacyErrorFilter());
  // Last = innermost: the activity record sees the handler's own return value, not the envelope.
  nest.useGlobalInterceptors(
    new SentryRouteInterceptor(),
    new ResponseInterceptor(),
    new LiveReadsInterceptor(),
    nest.get(ActivityInterceptor),
  );
  await nest.init();
  return nest;
};

let ready: ReturnType<typeof create> | undefined;

/** The one Nest application (memoised). `main.ts` listens on it; http specs use `createApp()`. */
export const createNestApp = () => (ready ??= create());

/** The underlying node:http server of the Nest app, for supertest. */
export const createApp = async () => (await createNestApp()).getHttpServer();

/** Closes providers (queues, workers) via Nest's shutdown hooks. */
export const closeApp = async () => {
  if (ready) await (await ready).close();
};
