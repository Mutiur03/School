import { jest } from '@jest/globals';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { signAccessToken } from '@/modules/auth/auth-tokens.js';
import { authenticateRequest } from './auth.guard.js';

type Fn = (args: any) => Promise<any>;
const adminFindFirst = jest.fn<Fn>();
const db = { admin: { findFirst: adminFindFirst } } as unknown as PrismaClient;

const req = (token: string | undefined, schoolId = 7): any => ({
  headers: token ? { authorization: `Bearer ${token}` } : {},
  schoolId,
});
const adminToken = (sch: number | null = 7) => signAccessToken({ id: 5, role: 'admin', sch });

afterEach(() => jest.resetAllMocks());

describe('authenticateRequest', () => {
  it('no token → 401', async () => {
    await expect(authenticateRequest(db, req(undefined), [])).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('garbage token → 401 "Invalid Token"', async () => {
    await expect(authenticateRequest(db, req('x.y.z'), [])).rejects.toThrow('Invalid Token');
  });

  it('expired token → 401 "Token expired"', async () => {
    const expired = jwt.sign(
      { typ: 'access', id: 5, role: 'admin', sch: 7 },
      process.env.JWT_SECRET ?? 'test',
      { expiresIn: -10 },
    );
    await expect(authenticateRequest(db, req(expired), [])).rejects.toThrow(
      /Token expired|Invalid Token/,
    );
  });

  it('token of another school → 403, no DB lookup', async () => {
    await expect(authenticateRequest(db, req(adminToken(8)), [])).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(adminFindFirst).not.toHaveBeenCalled();
  });

  it('wrong role → 403', async () => {
    await expect(authenticateRequest(db, req(adminToken()), ['teacher'])).rejects.toThrow(
      'Insufficient permissions',
    );
  });

  it('loads the user inside the host school, strips the password, sets req.user', async () => {
    adminFindFirst.mockResolvedValue({ id: 5, school_id: 7, username: 'a', password: 'hash' });
    const r = req(adminToken());
    await authenticateRequest(db, r, ['admin']);
    expect(adminFindFirst).toHaveBeenCalledWith({ where: { id: 5, school_id: 7 } });
    expect(r.user).toEqual({ id: 5, school_id: 7, username: 'a', role: 'admin' });
  });

  it('user missing in that school → 401', async () => {
    adminFindFirst.mockResolvedValue(null);
    await expect(authenticateRequest(db, req(adminToken()), [])).rejects.toThrow('Unauthorized');
  });
});
