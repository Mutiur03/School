import { Injectable } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NodeRequest as Request, NodeResponse as Response } from '@nestjs/platform-node';
import logger from '@/utils/logger.js';

const SENSITIVE_FIELDS = new Set([
  'password',
  'passwordConfirm',
  'confirmPassword',
  'newPassword',
  'oldPassword',
  'token',
  'secret',
  'authorization',
]);

const redact = (obj: unknown, depth = 0): unknown => {
  if (depth > 5 || typeof obj !== 'object' || obj === null) return obj;
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k,
      SENSITIVE_FIELDS.has(k.toLowerCase()) ? '[REDACTED]' : redact(v, depth + 1),
    ]),
  );
};

const getClientIp = (req: Request) =>
  ((req.headers['x-forwarded-for'] as string) || '').split(',')[0].trim() ||
  (req.headers['x-real-ip'] as string) ||
  req.socket?.remoteAddress ||
  'unknown';

/** One structured log line per response (status, duration, redacted body). */
@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: (error?: unknown) => void) {
    const startAt = process.hrtime.bigint();
    const originalEnd = res.end.bind(res) as (...args: unknown[]) => Response;

    res.end = function (...args: unknown[]) {
      const durationMs = Number(process.hrtime.bigint() - startAt) / 1e6;
      const statusCode = res.statusCode;

      const logPayload = {
        type: 'request',
        method: req.method,
        url: req.originalUrl || req.url,
        status: statusCode,
        duration_ms: parseFloat(durationMs.toFixed(2)),
        ip: getClientIp(req),
        user_agent: req.headers['user-agent'] || 'unknown',
        content_length: res.getHeader('content-length') || null,
        ...(req.user ? { user: { id: req.user.id, role: req.user.role } } : {}),
        body:
          req.method !== 'GET' && req.body && Object.keys(req.body).length > 0
            ? redact(req.body)
            : undefined,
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
