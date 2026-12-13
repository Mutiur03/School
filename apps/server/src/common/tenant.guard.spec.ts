import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { PRE_TENANT, SCHOOL_OR_SUPER_ADMIN_HOST } from './tenant-context.decorators.js';
import { TenantGuard } from './tenant.guard.js';
import type { TenantResolver } from './tenant.resolver.js';

const SUPER_HOST = 'admin.localhost'; // utils/superAdminDomain.ts
const schoolIdFor = jest.fn<(host: string) => Promise<number | null>>();
const tenants = { schoolIdFor } as unknown as TenantResolver;

const run = (host: string, flags: Record<string, boolean> = {}) => {
  const reflector = { getAllAndOverride: (key: string) => flags[key] } as unknown as Reflector;
  const req: any = { headers: { 'x-tenant-host': host } };
  const ctx = {
    getHandler: () => null,
    getClass: () => null,
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { req, result: new TenantGuard(tenants, reflector).canActivate(ctx) };
};

afterEach(() => jest.resetAllMocks());

describe('TenantGuard', () => {
  it('school host → req.schoolId set from the resolver', async () => {
    schoolIdFor.mockResolvedValue(7);
    const { req, result } = run('a.localhost');
    await expect(result).resolves.toBe(true);
    expect(schoolIdFor).toHaveBeenCalledWith('a.localhost');
    expect(req.schoolId).toBe(7);
  });

  it('unknown school host → 404', async () => {
    schoolIdFor.mockResolvedValue(null);
    await expect(run('nope.localhost').result).rejects.toBeInstanceOf(NotFoundException);
  });

  it('bare localhost → 404 without a lookup', async () => {
    await expect(run('localhost').result).rejects.toBeInstanceOf(NotFoundException);
    expect(schoolIdFor).not.toHaveBeenCalled();
  });

  it('super-admin host on a tenant route → 400 (no school)', async () => {
    await expect(run(SUPER_HOST).result).rejects.toBeInstanceOf(BadRequestException);
    expect(schoolIdFor).not.toHaveBeenCalled();
  });

  it('@SchoolOrSuperAdminHost: super-admin host passes with no school', async () => {
    const { req, result } = run(SUPER_HOST, { [SCHOOL_OR_SUPER_ADMIN_HOST]: true });
    await expect(result).resolves.toBe(true);
    expect(req.schoolId).toBeUndefined();
  });

  it('@SchoolOrSuperAdminHost: a school host still resolves its school', async () => {
    schoolIdFor.mockResolvedValue(3);
    const { req, result } = run('a.localhost', { [SCHOOL_OR_SUPER_ADMIN_HOST]: true });
    await expect(result).resolves.toBe(true);
    expect(req.schoolId).toBe(3);
  });

  it('@PreTenant: no lookup, no school, any host', async () => {
    const { req, result } = run('a.localhost', { [PRE_TENANT]: true });
    await expect(result).resolves.toBe(true);
    expect(schoolIdFor).not.toHaveBeenCalled();
    expect(req.schoolId).toBeUndefined();
  });
});
