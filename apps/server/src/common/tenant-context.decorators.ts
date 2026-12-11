import { SetMetadata } from '@nestjs/common';

export const PRE_TENANT = 'preTenant';
export const SCHOOL_OR_SUPER_ADMIN_HOST = 'schoolOrSuperAdminHost';

/**
 * Route runs before any school is known (super-admin `/platform/*`, public code lookup):
 * `TenantGuard` neither resolves a tenant nor requires one. The handler gates itself
 * (`Auth('super_admin')` + super-admin host) and must never read `@SchoolId()`.
 */
export const PreTenant = () => SetMetadata(PRE_TENANT, true);

/**
 * Route serves both a school host and the super-admin host (session refresh/logout): the school
 * is resolved when the host is a school's, and a missing school is allowed only on a
 * super-admin host.
 */
export const SchoolOrSuperAdminHost = () => SetMetadata(SCHOOL_OR_SUPER_ADMIN_HOST, true);
