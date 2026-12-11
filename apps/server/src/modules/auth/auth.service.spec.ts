import { jest } from '@jest/globals';
import { ConflictException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import bcrypt from 'bcrypt';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { AuthService } from './auth.service.js';
import { PlatformAuthService } from './platform-auth.service.js';

type Fn = (args: any) => Promise<any>;

const adminFindFirst = jest.fn<Fn>();
const adminFindUnique = jest.fn<Fn>();
const adminCreate = jest.fn<Fn>();
const adminDelete = jest.fn<Fn>();
const schoolFindUnique = jest.fn<Fn>();
const prisma = {
  admin: {
    findFirst: adminFindFirst,
    findUnique: adminFindUnique,
    create: adminCreate,
    delete: adminDelete,
  },
  school: { findUnique: schoolFindUnique },
} as unknown as PrismaClient;

afterEach(() => jest.resetAllMocks());

describe('AuthService.loginAdmin', () => {
  const service = new AuthService(prisma);

  it('looks the admin up inside the host school only', async () => {
    adminFindFirst.mockResolvedValue(null);
    await expect(service.loginAdmin(7, 'root', 'pw', 'web')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(adminFindFirst).toHaveBeenCalledWith({ where: { username: 'root', school_id: 7 } });
  });

  it('wrong password → 401 without issuing tokens', async () => {
    adminFindFirst.mockResolvedValue({
      id: 1,
      username: 'root',
      password: await bcrypt.hash('x', 4),
    });
    const issue = jest.spyOn(service, 'issueTokens');
    await expect(service.loginAdmin(7, 'root', 'pw', 'web')).rejects.toThrow('Invalid credentials');
    expect(issue).not.toHaveBeenCalled();
  });
});

describe('AuthService.logout', () => {
  it('ignores a missing or garbage token', async () => {
    const service = new AuthService(prisma);
    await expect(service.logout(undefined, 1)).resolves.toBeUndefined();
    await expect(service.logout('not-a-jwt', 1)).resolves.toBeUndefined();
  });
});

describe('PlatformAuthService admins', () => {
  const service = new PlatformAuthService(prisma);

  it('addAdmin: unknown school → 404, nothing created', async () => {
    schoolFindUnique.mockResolvedValue(null);
    await expect(service.addAdmin(9, 'a', 'secret1')).rejects.toBeInstanceOf(NotFoundException);
    expect(adminCreate).not.toHaveBeenCalled();
  });

  it('addAdmin: duplicate username → 409', async () => {
    schoolFindUnique.mockResolvedValue({ id: 9 });
    adminFindUnique.mockResolvedValue({ id: 1 });
    await expect(service.addAdmin(9, 'a', 'secret1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('addAdmin: stores a hash, scoped to the school', async () => {
    schoolFindUnique.mockResolvedValue({ id: 9 });
    adminFindUnique.mockResolvedValue(null);
    adminCreate.mockResolvedValue({ id: 4, username: 'a' });
    await expect(service.addAdmin(9, 'a', 'secret1')).resolves.toEqual({ id: 4, username: 'a' });
    const { data } = adminCreate.mock.calls[0][0];
    expect(data).toMatchObject({ username: 'a', role: 'admin', school_id: 9 });
    expect(data.password).not.toBe('secret1');
  });

  it('deleteAdmin: an admin of another school is a 404', async () => {
    adminFindFirst.mockResolvedValue(null);
    await expect(service.deleteAdmin(9, 3)).rejects.toBeInstanceOf(NotFoundException);
    expect(adminFindFirst).toHaveBeenCalledWith({
      where: { id: 3, school_id: 9 },
      select: { id: true, username: true },
    });
    expect(adminDelete).not.toHaveBeenCalled();
  });
});
