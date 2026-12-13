import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { NodeRequest as Request } from '@nestjs/platform-node';
import { patchRlsContext } from '@/config/rlsContextStore.js';
import { assertSuperAdminHostAllowed } from '@/utils/superAdminDomain.js';
import { resolveTenantHostname } from '@/utils/tenantHost.util.js';
import { PRE_TENANT, SCHOOL_OR_SUPER_ADMIN_HOST } from './tenant-context.decorators.js';
import { isBareLocalDevHost, TenantResolver } from './tenant.resolver.js';

const isSuperAdminHost = (req: Request) =>
  assertSuperAdminHostAllowed(req).then(
    () => true,
    () => false,
  );

/**
 * Global guard, first in the chain: resolves the school from the request host into
 * `req.schoolId` + the RLS context, and rejects requests that need a school but have none.
 * Super-admin hosts carry no school. Opt out with `@PreTenant()`, relax with
 * `@SchoolOrSuperAdminHost()`.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly tenants: TenantResolver,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    // HTTP only: WebSocket gateways check the tenant themselves on connect.
    if (ctx.getType() !== 'http') return true;
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PRE_TENANT, targets)) return true;

    const req = ctx.switchToHttp().getRequest<Request>();
    const superAdminHost = await isSuperAdminHost(req);

    if (!superAdminHost) {
      const hostname = resolveTenantHostname(req);
      if (isBareLocalDevHost(hostname)) {
        throw new NotFoundException(
          'School not found. Use a school subdomain (e.g. yourschool.localhost).',
        );
      }
      const schoolId = await this.tenants.schoolIdFor(hostname);
      if (!schoolId) throw new NotFoundException('School not found');
      req.schoolId = schoolId;
      patchRlsContext({ schoolId });
    }

    const optional = this.reflector.getAllAndOverride<boolean>(SCHOOL_OR_SUPER_ADMIN_HOST, targets);
    if (!req.schoolId && !(optional && superAdminHost)) {
      throw new BadRequestException('School context missing');
    }
    return true;
  }
}
