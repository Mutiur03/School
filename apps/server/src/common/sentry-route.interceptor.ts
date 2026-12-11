import { Injectable } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';
import { nameSentryRoute } from '@/config/sentry.js';

/**
 * Sentry traces/errors get the matched route pattern as their name (`GET /api/students/:id`).
 * The node adapter has no Express integration to do it, so the raw URL would be the name.
 */
@Injectable()
export class SentryRouteInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest<NodeRequest>();
    if (req.route?.path) nameSentryRoute(`${req.method} ${req.route.path}`);
    return next.handle();
  }
}
