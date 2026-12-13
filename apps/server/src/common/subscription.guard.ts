import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';
import type { NodeRequest as Request } from '@nestjs/platform-node';
import jwt from 'jsonwebtoken';
import { env } from '@/config/env.js';
import { BillingService } from '@/modules/billing/billing.service.js';

const TENANT_ROLES = new Set(['admin', 'teacher', 'student']);
const ALLOWED_WHEN_LOCKED = new Set([
  'GET /api/school/billing',
  'GET /api/school/subscription-access',
]);

/** 402 body the clients read `data` from (access_state, is_locked, ...). `LegacyErrorFilter` sends it as-is. */
const locked = (message: string, data: unknown) =>
  new HttpException({ success: false, message, data, errors: [] }, 402);

/**
 * Global guard after `TenantGuard`: a school whose subscription is locked gets 402 on every
 * tenant-role request, except auth (login/refresh/logout must keep working) and billing reads.
 */
@Injectable()
export class SubscriptionGuard implements CanActivate {
  async canActivate(ctx: ExecutionContext) {
    // HTTP only: WebSocket gateways check the subscription themselves on connect.
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    const path = (req.originalUrl || req.url || '').split('?')[0];
    if (path.startsWith('/api/auth/')) return true;

    const token = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : undefined;
    if (!token || !req.schoolId) return true;

    let role: string | undefined;
    try {
      role = (jwt.verify(token, env.JWT_SECRET) as { role?: string }).role;
    } catch {
      // Expired/invalid access token: let the auth guard return 401 so refresh can run.
      return true;
    }
    if (!role || !TENANT_ROLES.has(role)) return true;
    if (ALLOWED_WHEN_LOCKED.has(`${(req.method ?? 'GET').toUpperCase()} ${path}`)) return true;

    try {
      const access = await BillingService.getAccessForSchool(req.schoolId);
      if (!access.is_locked) return true;
      throw locked(
        'Subscription access is locked. Renew the annual subscription to continue.',
        access,
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw locked('Subscription access is unavailable. Contact the platform administrator.', {
        access_state: 'locked',
        is_locked: true,
      });
    }
  }
}
