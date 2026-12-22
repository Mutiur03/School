import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  mixin,
  UnauthorizedException,
} from '@nestjs/common';
import type { NodeRequest as Request } from '@nestjs/platform-node';
import jwt from 'jsonwebtoken';
import { syncSentryUser } from '@/config/sentry.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { recordAppUse } from '@/modules/app-usage/app-usage.recorder.js';
import { AuthSessionStore, type SessionOwner } from '@/modules/auth/auth-sessions.js';
import { verifyAccessToken } from '@/modules/auth/auth-tokens.js';
import { assertSuperAdminHostAllowed } from '@/utils/superAdminDomain.js';
import { bearerTokenOf } from './bearer-token.js';
import { PRISMA } from './prisma.module.js';

const TOUCH_TTL_S = 60;

/**
 * Bump auth_sessions.last_used_at at most once per minute per session. Fire-and-forget:
 * Redis or DB trouble never blocks or fails the request.
 */
async function touchSession(db: PrismaClient, owner: SessionOwner, sid: string) {
  try {
    const { redis } = await import('@/config/redis.js');
    if ((await redis.set(`sess_touch:${sid}`, '1', 'EX', TOUCH_TTL_S, 'NX')) !== 'OK') return;
  } catch {
    return; // fail open: skip the touch rather than hammer the DB without a throttle
  }
  await new AuthSessionStore(db).touch(owner, sid);
}

/** Feed the platform App usage page (school users only). Fire-and-forget, like the touch. */
async function recordUse(db: PrismaClient, req: Request, role: string, userId: number) {
  // Unit and HTTP tests skip it: the recorder has its own tests, and a stray Redis client would
  // keep Jest open.
  if (role === 'super_admin' || !req.schoolId || process.env.NODE_ENV === 'test') return;
  const { redis } = await import('@/config/redis.js');
  await recordAppUse(db, redis, req, { role, userId, schoolId: req.schoolId });
}

/**
 * Verify the bearer token, load its user inside the host's school (super_admin: super-admin
 * host only) and set `req.user`. Throws Nest HTTP exceptions; the filter maps them.
 */
export async function authenticateRequest(
  db: PrismaClient,
  req: Request,
  roles: readonly string[],
): Promise<void> {
  const token = bearerTokenOf(req);
  if (!token) throw new UnauthorizedException('Unauthorized');

  let decoded;
  try {
    // Rejects refresh tokens (typ claim) even when both are signed with the same secret.
    decoded = verifyAccessToken(token);
  } catch (error) {
    throw new UnauthorizedException(
      error instanceof jwt.TokenExpiredError ? 'Token expired' : 'Invalid Token',
    );
  }
  if (!decoded?.id) throw new UnauthorizedException('Invalid Token');

  const { role, id } = decoded;
  // Token issued for another school than the one this host resolves to.
  if (role !== 'super_admin' && decoded.sch !== null && decoded.sch !== req.schoolId) {
    throw new ForbiddenException('Forbidden: Tenant context mismatch');
  }
  if (roles.length > 0 && !roles.includes(role)) {
    throw new ForbiddenException('Forbidden: Insufficient permissions');
  }

  let user: any = null;
  if (role === 'super_admin') {
    // A super-admin token off the super-admin host is not a usable credential there: 401, not 403.
    await assertSuperAdminHostAllowed(req).catch(() => {
      throw new UnauthorizedException('Invalid Token');
    });
    user = await db.superAdmin.findUnique({ where: { id } });
  } else {
    const school_id = req.schoolId;
    if (!school_id) throw new BadRequestException('School context missing');
    if (role === 'admin') user = await db.admin.findFirst({ where: { id, school_id } });
    else if (role === 'teacher') {
      user = await db.teachers.findFirst({
        where: { id, school_id, available: true },
        include: { levels: true },
      });
    } else if (role === 'student') user = await db.students.findFirst({ where: { id, school_id } });
    else throw new UnauthorizedException('Invalid Token');
  }
  if (!user) throw new UnauthorizedException('Unauthorized');

  if (role !== 'super_admin' && user.school_id !== req.schoolId) {
    throw new ForbiddenException('Forbidden: Tenant context mismatch');
  }

  delete user.password;
  req.user = { ...user, role };
  if (decoded.sid) {
    req.sid = decoded.sid;
    void touchSession(
      db,
      { role, userId: id, schoolId: role === 'super_admin' ? null : (req.schoolId ?? null) },
      decoded.sid,
    ).catch(() => undefined);
  }
  void recordUse(db, req, role, id).catch(() => undefined);
  syncSentryUser(req.user);
}

const build = (roles: string[], optional: boolean) => {
  @Injectable()
  class AuthGuard implements CanActivate {
    constructor(@Inject(PRISMA) private readonly db: PrismaClient) {}

    async canActivate(ctx: ExecutionContext) {
      const req = ctx.switchToHttp().getRequest<Request>();
      if (!optional) {
        await authenticateRequest(this.db, req, roles);
        return true;
      }
      // Attach req.user when a valid token is present; continue anonymously otherwise.
      if (!bearerTokenOf(req)) return true;
      try {
        await authenticateRequest(this.db, req, roles);
      } catch {
        delete req.user;
      }
      return true;
    }
  }
  return mixin(AuthGuard);
};

/** `@UseGuards(Auth('admin'))`: bearer token required, role must be one of `roles` (any if empty). */
export const Auth = (...roles: string[]) => build(roles, false);

/** `@UseGuards(OptionalAuth())`: attaches `req.user` when the token is valid, never rejects. */
export const OptionalAuth = (...roles: string[]) => build(roles, true);
