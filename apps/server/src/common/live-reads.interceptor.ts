import { CallHandler, ExecutionContext, Injectable } from '@nestjs/common';
import type { NestInterceptor } from '@nestjs/common';
import type { NodeRequest as Request, NodeResponse as Response } from '@nestjs/platform-node';
import { tap } from 'rxjs';
import { env } from '@/config/env.js';
import { patchRlsContext } from '@/config/rlsContextStore.js';

export const LIVE_READS_HEADER = 'X-Live-Reads';

/**
 * Sends the tables a GET read as `X-Live-Reads: marks,students`; the app refetches the query when
 * one of them changes (modules/live). An interceptor runs after the guards, so the tables every
 * request reads to authenticate are not counted.
 */
@Injectable()
export class LiveReadsInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    if (env.LIVE_UPDATES === 'off' || ctx.getType() !== 'http') return next.handle();
    const http = ctx.switchToHttp();
    if (http.getRequest<Request>().method !== 'GET') return next.handle();
    const reads = new Set<string>();
    patchRlsContext({ reads });
    return next.handle().pipe(
      tap(() => {
        const res = http.getResponse<Response>();
        if (!res.headersSent) res.setHeader(LIVE_READS_HEADER, [...reads].sort().join(','));
      }),
    );
  }
}
