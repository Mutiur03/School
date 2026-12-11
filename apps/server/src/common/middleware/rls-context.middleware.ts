import { Injectable } from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NodeRequest as Request, NodeResponse as Response } from '@nestjs/platform-node';
import { runWithRlsContext } from '@/config/rlsContextStore.js';
import { accessTokenRole } from '@/modules/auth/auth-tokens.js';

/** Per-request RLS context (AsyncLocalStorage); `TenantGuard` patches the school into it. */
@Injectable()
export class RlsContextMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: (error?: unknown) => void) {
    // Role of a valid ACCESS token only; refresh tokens never set super-admin RLS context.
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length)
      : undefined;

    runWithRlsContext(
      {
        schoolId: req.schoolId,
        isSuperAdmin: accessTokenRole(token) === 'super_admin',
        inRlsTransaction: false,
      },
      () => next(),
    );
  }
}
