import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';
import * as Sentry from '@sentry/node';

const sentryDsn = process.env.SENTRY_DSN;
const production = process.env.NODE_ENV === 'production';
/** Tempo (or any OTLP/HTTP collector), e.g. `http://tempo:4318`. Spans go there next to Sentry. */
const otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
// Service name shown in Tempo (the worker can override it with its own env).
process.env.OTEL_SERVICE_NAME ??= 'school-server';

type SentryAuthUser = {
  role: string;
  id: number | string | bigint;
  email?: string | null;
  username?: string | null;
  name?: string | null;
};

export function initSentry() {
  if (!sentryDsn && !otlpEndpoint) {
    return;
  }

  Sentry.init({
    // Sentry itself stays production-only; with only OTLP set (dev) it just drives the tracing.
    dsn: production ? sentryDsn : undefined,
    environment: process.env.NODE_ENV ?? 'development',
    enabled: production || Boolean(otlpEndpoint),
    // Sentry v10 runs on OpenTelemetry: a second span processor mirrors every span to Tempo.
    openTelemetrySpanProcessors: otlpEndpoint
      ? [new BatchSpanProcessor(new OTLPTraceExporter())]
      : [],
    // Prisma 7 generated ESM (`internal/class.js`) dies under import-in-the-middle.
    registerEsmLoaderHooks: false,
    integrations: [
      // Prometheus scrapes this every 30s; no span, so no Tempo/Sentry noise.
      Sentry.httpIntegration({
        ignoreIncomingRequests: (url) => url.startsWith('/api/metrics'),
      }),
      Sentry.prismaIntegration(),
      Sentry.consoleLoggingIntegration({ levels: ['log', 'warn', 'error'] }),
    ],
    // Record every span so Tempo gets all requests; Sentry still only receives its 20% share below.
    tracesSampleRate: 1,
    beforeSendTransaction: (event) => (!production || Math.random() < 0.2 ? event : null),
    initialScope: {
      tags: { app: 'server' },
    },
    enableLogs: true,
  });
}

export function syncSentryUser(user: SentryAuthUser | null | undefined) {
  if (!sentryDsn) {
    return;
  }

  if (!user) {
    Sentry.setUser(null);
    return;
  }

  Sentry.setTag('role', user.role);
  Sentry.setUser({
    id: String(user.id),
    ...(user.email ? { email: user.email } : {}),
    ...(user.username ? { username: user.username } : user.name ? { username: user.name } : {}),
  });
}

/** Names the request's trace + error scope by route pattern ("GET /api/students/:id"), not the raw URL. */
export function nameSentryRoute(name: string) {
  if (!sentryDsn && !otlpEndpoint) {
    return;
  }

  Sentry.getCurrentScope().setTransactionName(name);
  const active = Sentry.getActiveSpan();
  if (active) {
    const root = Sentry.getRootSpan(active);
    Sentry.updateSpanName(root, name);
    root.setAttribute('sentry.source', 'route');
  }
}

export function captureServerException(error: unknown) {
  if (!sentryDsn) {
    return;
  }

  Sentry.captureException(error);
}

export function recordSlowQueryBreadcrumb(event: {
  query: string;
  params: string;
  duration: number;
}) {
  if (!sentryDsn) {
    return;
  }

  Sentry.addBreadcrumb({
    category: 'db.query',
    message: event.query,
    level: 'warning',
    data: {
      duration_ms: event.duration,
      params: event.params,
    },
  });
}

export function recordDatabasePoolMetrics(stats: {
  total: number;
  active: number;
  idle: number;
  maxConnections: number;
  prismaPool: number | null;
}) {
  if (!sentryDsn || process.env.NODE_ENV !== 'production') {
    return;
  }

  Sentry.metrics.gauge('db.connections.total', stats.total);
  Sentry.metrics.gauge('db.connections.active', stats.active);
  Sentry.metrics.gauge('db.connections.idle', stats.idle);
  Sentry.metrics.gauge('db.connections.postgres_max', stats.maxConnections);

  if (stats.prismaPool !== null) {
    Sentry.metrics.gauge('db.connections.prisma_pool_limit', stats.prismaPool);
  }
}

export { Sentry };
