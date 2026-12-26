import { ForbiddenException } from '@nestjs/common';
import { resolveTenantHostname } from '@/utils/tenantHost.util.js';
import type { NodeRequest as Request } from '@nestjs/platform-node';

const SUPER_ADMIN_HOSTS = new Set(['admin.localhost', 'superadmin.mutiurrahman.com']);

export const isSuperAdminHostname = (hostname: string) =>
  SUPER_ADMIN_HOSTS.has(hostname.toLowerCase());

export const assertSuperAdminHostAllowed = async (req: Request) => {
  if (!isSuperAdminHostname(resolveTenantHostname(req))) {
    throw new ForbiddenException('Access denied: Invalid host for super admin');
  }
  return true;
};
