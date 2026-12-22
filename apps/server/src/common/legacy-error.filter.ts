import { Catch, ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { NodeRequest as Request, NodeResponse as Response } from '@nestjs/platform-node';
import { captureServerException } from '@/config/sentry.js';
import { Prisma } from '@/generated/prisma/client.js';
import { buildClientErrorBody } from '@/utils/clientErrorBody.js';
import logger from '@/utils/logger.js';

const PRISMA_HTTP: Record<string, () => HttpException> = {
  P2002: () => new ConflictException('A record with this information already exists'),
  P2003: () => new ConflictException('Record is in use and cannot be removed'),
  P2025: () => new NotFoundException('Record not found'),
};

const isRawDatabaseError = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError ||
  error instanceof Prisma.PrismaClientUnknownRequestError ||
  error instanceof Prisma.PrismaClientRustPanicError ||
  error instanceof Prisma.PrismaClientInitializationError ||
  error instanceof Prisma.PrismaClientValidationError;

/** ValidationPipe puts its messages in an array; join them so clients can toast `message`. */
const httpMessage = (error: HttpException) => {
  const { message } = error.getResponse() as { message?: string | string[] };
  return Array.isArray(message) ? message.join(', ') : error.message;
};

/** `new BadRequestException({ message, errors })` keeps `errors` (field messages) in the client body. */
const httpErrors = (error: HttpException): unknown[] => {
  const body = error.getResponse() as { errors?: unknown };
  return Array.isArray(body?.errors) ? body.errors : [];
};

const clientIp = (req: Request) =>
  (
    (Array.isArray(req.headers['x-forwarded-for'])
      ? req.headers['x-forwarded-for'][0]
      : req.headers['x-forwarded-for']) || ''
  )
    .split(',')[0]
    .trim() || req.socket?.remoteAddress;

/**
 * Every error (Nest routes, guards, unmatched paths) → `{ success: false, message, errors, error }`.
 * Never puts Error.stack / absolute paths in the client body (any NODE_ENV); 500s keep them in
 * the server log and Sentry only.
 */
@Catch()
export class LegacyErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    // Map known Prisma errors to HTTP exceptions before the generic handling.
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const factory = PRISMA_HTTP[error.code];
      if (factory) return this.catch(factory(), host);
    }

    if (error instanceof HttpException) {
      // Nest's unmatched-path 404 reads "Cannot GET /x". A NotFoundException thrown by a handler keeps its own message.
      if (error instanceof NotFoundException && error.message.startsWith('Cannot ')) {
        res.status(404).json({ success: false, message: 'Route not found' });
        return;
      }
      // A full `{ success: false, ... }` body (e.g. the 402 subscription gate) is sent as-is.
      const body = error.getResponse() as { success?: boolean };
      if (body && typeof body === 'object' && body.success === false) {
        res.status(error.getStatus()).json(body);
        return;
      }
    }

    const status = error instanceof HttpException ? error.getStatus() : 500;
    const err = error as Error;
    const message =
      error instanceof HttpException
        ? httpMessage(error)
        : isRawDatabaseError(error)
          ? 'Internal server error'
          : err?.message || 'Internal server error';

    if (status >= 500) captureServerException(error);
    logger[status >= 500 ? 'error' : 'warn'](
      status >= 500 ? 'Unhandled server error' : 'Client error response',
      {
        status,
        message,
        stack: status >= 500 ? err?.stack : undefined,
        // Path only: a query string can carry a phone or a name (the request log redacts it).
        url: (req.originalUrl || req.url || '').split('?')[0],
        method: req.method,
        ip: clientIp(req),
      },
    );
    res
      .status(status)
      .json(buildClientErrorBody(message, error instanceof HttpException ? httpErrors(error) : []));
  }
}
