import { collectDefaultMetrics, Histogram, Registry } from 'prom-client';

/** Prometheus registry served at `GET /api/metrics`. Process/event-loop/GC metrics come for free. */
export const registry = new Registry();
collectDefaultMetrics({ register: registry });

/** One observation per response, labelled by route *pattern* (`/api/students/:id`), never the raw URL. */
export const httpDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});
