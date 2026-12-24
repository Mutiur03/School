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

/**
 * Any key containing one of these has its value replaced, wherever it appears (body, response,
 * query). Covers credentials, one-time codes and personal data. `search` is here because staff
 * search by phone, name and birth registration number.
 */
const SENSITIVE_KEY =
  /password|token|secret|authorization|cookie|api_?key|otp|code|phone|mobile|whatsapp|birth|nid$|nid_|national_?id|address|village|upazila|district|post_?office|email|search/i;
const MAX_BODY_BYTES = 8 * 1024;
/** `LOG_BODIES=false` also drops the listed fields below and the error envelope (metadata only). */
const LOG_BODIES = process.env.LOG_BODIES !== 'false';
const SKIP = new Set(['/api/metrics', '/api/health', '/api/visitor-pings']);

/**
 * Request bodies are NOT logged, except these fields of these routes: school set-up data with no
 * personal data in it. A route or field that is not listed never reaches the logs, so a new form
 * is private by default.
 */
const LOGGED_BODY_FIELDS: { route: RegExp; fields: string[] }[] = [
  {
    route: /^\/api\/exams(\/|$)/,
    fields: [
      'exams',
      'exam_type_id',
      'exam_year',
      'levels',
      'start_date',
      'end_date',
      'result_date',
      'return_date',
      'visible',
    ],
  },
  { route: /^\/api\/holidays(\/|$)/, fields: ['start_date', 'end_date', 'is_optional'] },
  {
    route: /^\/api\/levels(\/|$)/,
    fields: ['class_name', 'section', 'year', 'teacher_id'],
  },
  {
    route: /^\/api\/marks\/fourth-subjects$/,
    fields: ['class', 'year', 'group', 'subjectId'],
  },
  { route: /^\/api\/attendance\/sms$/, fields: ['date', 'level', 'section', 'year'] },
];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export const redact = (obj: unknown, depth = 0): unknown => {
  if (depth > 8 || !isObject(obj)) return obj;
  if (Array.isArray(obj)) return obj.map((v) => redact(v, depth + 1));
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k,
      SENSITIVE_KEY.test(k) ? '[REDACTED]' : redact(v, depth + 1),
    ]),
  );
};

/** Keeps only `fields`, at every depth. */
const pick = (value: unknown, fields: string[], depth = 0): unknown => {
  if (depth > 8 || !isObject(value)) return value;
  if (Array.isArray(value)) return value.map((v) => pick(v, fields, depth + 1));
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => fields.includes(k))
      .map(([k, v]) => [k, pick(v, fields, depth + 1)]),
  );
};

/** The listed fields of a listed route's body; undefined for every other route. */
export const loggableBody = (path: string, body: unknown): unknown => {
  const rule = LOGGED_BODY_FIELDS.find(({ route }) => route.test(path));
  if (!rule || !isObject(body) || Object.keys(body).length === 0) return undefined;
  const out = redact(pick(body, rule.fields));
  const bytes = Buffer.byteLength(JSON.stringify(out));
  return bytes > MAX_BODY_BYTES ? `[${bytes} bytes, not logged]` : out;
};

/** Why a request failed: `message` and the names of the refused fields. Never the response data. */
export const loggableError = (raw: string): unknown => {
  try {
    const { message, errors } = JSON.parse(raw) as { message?: unknown; errors?: unknown };
    const fields = Array.isArray(errors)
      ? errors.map((e) => (isObject(e) ? (e.field ?? e.path) : undefined)).filter(Boolean)
      : [];
    return {
      ...(typeof message === 'string' ? { message } : {}),
      ...(fields.length ? { fields } : {}),
    };
  } catch {
    return undefined;
  }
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

/** Display name of a school for metric labels; its id until the names have loaded. */
export const schoolNameOf = (id: number): string => {
  refreshSchoolNames();
  return schoolNames.get(id) ?? String(id);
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
 * `school_id`), the few listed body fields, and the message of a failed request. Also feeds the Prometheus latency histogram.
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

    // Only an error response is looked at (its message); successful responses are never kept.
    let captured = '';
    const capture = (chunk: unknown) => {
      if (!LOG_BODIES || res.statusCode < 400) return;
      if (typeof chunk !== 'string' && !Buffer.isBuffer(chunk)) return;
      if (captured.length < MAX_BODY_BYTES) captured += Buffer.from(chunk).toString('utf8');
    };

    const originalWrite = res.write.bind(res) as (...args: unknown[]) => boolean;
    res.write = function (...args: unknown[]) {
      capture(args[0]);
      return originalWrite(...args);
    } as Response['write'];

    const originalEnd = res.end.bind(res) as (...args: unknown[]) => Response;
    res.end = function (...args: unknown[]) {
      capture(args[0]);
      const durationMs = Number(process.hrtime.bigint() - startAt) / 1e6;
      const statusCode = res.statusCode;
      const route = req.route?.path ?? 'unmatched';
      httpDuration
        .labels(req.method ?? 'UNKNOWN', route, String(statusCode))
        .observe(durationMs / 1000);

      const isJson = String(res.getHeader('content-type') ?? '').includes('json');
      const [path = '', search] = url.split('?');
      const query = search ? Object.fromEntries(new URLSearchParams(search)) : undefined;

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
        body: LOG_BODIES && req.method !== 'GET' ? loggableBody(path, req.body) : undefined,
        response: isJson && captured ? loggableError(captured) : undefined,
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
