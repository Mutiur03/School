import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NodeRequest as Request, NodeResponse as Response } from '@nestjs/platform-node';
import { trace } from '@opentelemetry/api';
import { prisma } from '@/config/prisma.js';
import { httpDuration } from '@/common/metrics.js';
import { clientIpOf, deviceOf } from '@/modules/auth/client-info.js';
import { NOOP_IP_LOCATOR, sharedIpLocator, type IpLocator } from '@/modules/auth/ip-locator.js';
import logger from '@/utils/logger.js';

/** Any key containing one of these has its value replaced (request and response bodies, query). */
const SENSITIVE_KEY = /password|token|secret|authorization|cookie|api_?key|otp/i;
const MAX_BODY_BYTES = 8 * 1024;
/** `LOG_BODIES=false` drops request/response bodies from the logs (metadata is still logged). */
const LOG_BODIES = process.env.LOG_BODIES !== 'false';
const SKIP = new Set(['/api/metrics', '/api/health']);

export const redact = (obj: unknown, depth = 0): unknown => {
  if (depth > 8 || typeof obj !== 'object' || obj === null) return obj;
  if (Array.isArray(obj)) return obj.map((v) => redact(v, depth + 1));
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k,
      SENSITIVE_KEY.test(k) ? '[REDACTED]' : redact(v, depth + 1),
    ]),
  );
};

/** Parsed + redacted when it fits the cap; otherwise a redacted raw prefix (truncated JSON can't be parsed). */
export const toLoggable = (raw: string, totalBytes: number): unknown => {
  if (!raw) return undefined;
  if (totalBytes <= MAX_BODY_BYTES) {
    try {
      return redact(JSON.parse(raw));
    } catch {
      return raw; // non-JSON text (urlencoded etc.)
    }
  }
  const masked = raw.replace(
    /"([^"]*(?:password|token|secret|authorization|cookie|api_?key|otp)[^"]*)"\s*:\s*"[^"]*"/gi,
    '"$1":"[REDACTED]"',
  );
  return `${masked.slice(0, MAX_BODY_BYTES)}…[truncated, ${totalBytes} bytes total]`;
};

/** school id -> display name, refreshed lazily at most every 10 min (schools rarely change). */
const SCHOOL_NAMES_TTL_MS = 10 * 60_000;
let schoolNames = new Map<number, string>();
let schoolNamesAt = 0;
const refreshSchoolNames = () => {
  if (Date.now() - schoolNamesAt < SCHOOL_NAMES_TTL_MS) return;
  schoolNamesAt = Date.now(); // also throttles retries after a failure
  prisma.school
    .findMany({ select: { id: true, name: true, shortName: true } })
    .then((rows) => {
      schoolNames = new Map(rows.map((r) => [r.id, r.shortName?.trim() || r.name]));
    })
    .catch(() => undefined);
};

/** Display name for the log: teacher/student `name`, admin `username`, super-admin `email`. */
const userName = (u: NonNullable<Request['user']>) => {
  const v = u as { name?: string; username?: string; email?: string };
  return v.name ?? v.username ?? v.email;
};

// Noop until the GeoIP db has loaded (or forever when GEOIP_DB_PATH is unset).
let locator: IpLocator = NOOP_IP_LOCATOR;
void sharedIpLocator().then((l) => (locator = l));

const requestId = (req: Request) => {
  const incoming = req.headers['x-request-id'];
  return typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
};

/**
 * One structured log line per response: status, duration, ids (`request_id`, `trace_id`,
 * `school_id`), redacted request + response body. Also feeds the Prometheus latency histogram.
 * Shipped to Loki by Alloy (see `observability/`).
 */
@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: (error?: unknown) => void) {
    const url = req.originalUrl || req.url || '';
    if (SKIP.has(url.split('?')[0])) return next();

    const startAt = process.hrtime.bigint();
    const id = requestId(req);
    res.setHeader('x-request-id', id);

    // Keep the first MAX_BODY_BYTES of the response; count the rest.
    let captured = '';
    let responseBytes = 0;
    const capture = (chunk: unknown) => {
      if (typeof chunk !== 'string' && !Buffer.isBuffer(chunk)) return;
      const buf = Buffer.from(chunk);
      if (captured.length < MAX_BODY_BYTES) captured += buf.toString('utf8', 0, MAX_BODY_BYTES);
      responseBytes += buf.length;
    };

    const originalWrite = res.write.bind(res) as (...args: unknown[]) => boolean;
    res.write = function (...args: unknown[]) {
      if (LOG_BODIES) capture(args[0]);
      return originalWrite(...args);
    } as Response['write'];

    const originalEnd = res.end.bind(res) as (...args: unknown[]) => Response;
    res.end = function (...args: unknown[]) {
      if (LOG_BODIES) capture(args[0]);
      const durationMs = Number(process.hrtime.bigint() - startAt) / 1e6;
      const statusCode = res.statusCode;
      const route = req.route?.path ?? 'unmatched';
      httpDuration
        .labels(req.method ?? 'UNKNOWN', route, String(statusCode))
        .observe(durationMs / 1000);

      const isJson = String(res.getHeader('content-type') ?? '').includes('json');
      const [path = '', search] = url.split('?');
      const query = search ? Object.fromEntries(new URLSearchParams(search)) : undefined;
      const rawBody =
        LOG_BODIES && req.method !== 'GET' && req.body && Object.keys(req.body).length > 0
          ? JSON.stringify(req.body)
          : '';

      if (req.schoolId) refreshSchoolNames(); // the first request after boot logs without the name
      const ip = clientIpOf(req);
      const location = locator.locate(ip);
      const logPayload = {
        type: 'request',
        request_id: id,
        trace_id: trace.getActiveSpan()?.spanContext().traceId,
        method: req.method,
        url: path,
        route,
        status: statusCode,
        duration_ms: parseFloat(durationMs.toFixed(2)),
        school_id: req.schoolId,
        school_name: req.schoolId ? schoolNames.get(req.schoolId) : undefined,
        ip,
        location,
        device: deviceOf(req),
        // Same rule as app-usage: the native app sends `X-Client: native`, everything else is web.
        client: req.headers['x-client'] === 'native' ? 'native' : 'web',
        user_agent: req.headers['user-agent'] || 'unknown',
        content_length: res.getHeader('content-length') || null,
        ...(req.user
          ? { user: { id: req.user.id, name: userName(req.user), role: req.user.role } }
          : {}),
        query: query && redact(query),
        body: toLoggable(rawBody, Buffer.byteLength(rawBody)),
        response: LOG_BODIES && isJson ? toLoggable(captured, responseBytes) : undefined,
      };

      if (statusCode >= 500) {
        logger.error('Server error response', logPayload);
      } else if (statusCode >= 400) {
        logger.warn('Client error response', logPayload);
      } else {
        logger.http('Request completed', logPayload);
      }

      return originalEnd(...args);
    } as Response['end'];

    next();
  }
}
