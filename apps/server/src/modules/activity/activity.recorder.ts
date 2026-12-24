import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import type { NodeRequest as Request } from '@nestjs/platform-node';
import type { ActivityChanges, ActivityRole } from '@school/shared-schemas';
import { runWithRlsContext } from '@/config/rlsContextStore.js';
import type { Prisma, PrismaClient } from '@/generated/prisma/client.js';
import logger from '@/utils/logger.js';
import { PRISMA } from '../../common/prisma.module.js';
import { clientIpOf, deviceOf } from '../auth/client-info.js';
import { sharedIpLocator, type IpLocator } from '../auth/ip-locator.js';
import { isCloudflareIp } from './cloudflare-ip.js';

/** Wrong passwords for one login from one address within this time are one entry with a count. */
export const FAILED_WINDOW_MS = 15 * 60 * 1000;

export interface Actor {
  role: ActivityRole;
  id: number | null;
  name: string | null;
}

export interface NewEntry {
  schoolId: number | null;
  actor: Actor;
  area: string;
  action: string;
  title: string;
  detail?: string | null;
  changes?: ActivityChanges;
}

const cut = (s: string | null | undefined, max: number) =>
  s ? (s.length > max ? `${s.slice(0, max - 1)}…` : s) : null;

/** Display name of a signed-in user: teacher/student name, admin username, super-admin email. */
export const actorOf = (user: Request['user'] | Record<string, any> | undefined): Actor => {
  if (!user) return { role: 'public', id: null, name: null };
  const u = user as { id?: number; role: string; name?: string; username?: string; email?: string };
  return {
    role: u.role as ActivityRole,
    id: u.id ?? null,
    name: cut(u.name ?? u.username ?? u.email, 150),
  };
};

const LOGIN_LABEL = {
  admin: 'Admin',
  teacher: 'Teacher',
  student: 'Student',
  super_admin: 'Super admin',
} as const;
type LoginRole = keyof typeof LOGIN_LABEL;

/**
 * Writes the entries. Never part of the person's request: it runs after their save succeeded, on
 * its own connection and RLS context, and a failure is only logged. Shutdown waits for the
 * entries still being written, so a deploy loses none.
 */
@Injectable()
export class ActivityRecorder implements OnModuleDestroy {
  private readonly pending = new Set<Promise<void>>();

  constructor(@Inject(PRISMA) private readonly db: PrismaClient) {}

  async onModuleDestroy() {
    await this.flush();
  }

  /** Waits for every entry handed over so far. */
  async flush() {
    while (this.pending.size) await Promise.all(this.pending);
  }

  /** Runs `job` in the background; it can neither throw into nor delay the request. */
  later(job: () => Promise<void>) {
    const p: Promise<void> = Promise.resolve()
      .then(job)
      .catch((error) => {
        logger.error('[activity] entry not recorded', {
          error: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => this.pending.delete(p));
    this.pending.add(p);
  }

  async write(req: Request, entry: NewEntry, { withIp = false } = {}) {
    const { ip, ...where } = await this.whereFrom(req);
    await runWithRlsContext(
      { schoolId: entry.schoolId ?? undefined, isSuperAdmin: entry.schoolId === null },
      async () =>
        this.db.activity_logs.create({
          data: {
            ...this.row(entry),
            ...where,
            ip: withIp ? ip : null,
          },
          select: { id: true },
        }),
    );
  }

  /**
   * A wrong password. The typed login is kept only when that login exists: people type their
   * password into the wrong box. The entry never points at the login's owner as the one who did it.
   */
  async failedSignIn(req: Request, role: LoginRole, schoolId: number | null, body: any) {
    const login = await this.loginName(role, schoolId, body);
    const label = LOGIN_LABEL[role];
    const detail = login ? `${label} login ${login}` : `${label} login that doesn’t exist`;
    const { ip, ...where } = await this.whereFrom(req);
    const now = new Date();
    // Only this context may change a row (RLS), so it also looks for the earlier try.
    await runWithRlsContext({ isSuperAdmin: true }, async () => {
      const earlier = await this.db.activity_logs.findFirst({
        where: {
          school_id: schoolId,
          action: 'failed',
          detail: cut(detail, 300),
          ip,
          created_at: { gte: new Date(now.getTime() - FAILED_WINDOW_MS) },
        },
        orderBy: { created_at: 'desc' },
        select: { id: true, first_at: true, created_at: true },
      });
      if (earlier) {
        await this.db.activity_logs.update({
          where: { id: earlier.id },
          data: {
            tries: { increment: 1 },
            first_at: earlier.first_at ?? earlier.created_at,
            created_at: now,
          },
          select: { id: true },
        });
        return;
      }
      await this.db.activity_logs.create({
        data: {
          ...this.row({
            schoolId,
            actor: { role: 'unknown', id: null, name: null },
            area: 'sign_in',
            action: 'failed',
            title: 'Failed sign-in',
            detail,
          }),
          ...where,
          ip,
          created_at: now,
        },
        select: { id: true },
      });
    });
  }

  private row(e: NewEntry) {
    return {
      school_id: e.schoolId,
      actor_role: e.actor.role,
      actor_id: e.actor.id,
      actor_name: e.actor.name,
      area: e.area,
      action: e.action,
      title: cut(e.title, 100) ?? '',
      detail: cut(e.detail, 300),
      ...(e.changes ? { changes: e.changes as unknown as Prisma.InputJsonValue } : {}),
    };
  }

  /** Device, app or web, and the city of the connection. An address of Cloudflare's own is unknown. */
  private async whereFrom(req: Request) {
    const given = clientIpOf(req);
    const ip = given && !isCloudflareIp(given) ? given : null;
    const locator: IpLocator = await sharedIpLocator();
    const device = deviceOf(req);
    return {
      ip,
      client: req.headers['x-client'] === 'native' ? 'native' : 'web',
      location: locator.locate(ip),
      ...(device ? { device: device as Prisma.InputJsonValue } : {}),
    };
  }

  private async loginName(role: LoginRole, schoolId: number | null, body: any) {
    if (role === 'super_admin') {
      const row = await runWithRlsContext({ isSuperAdmin: true }, async () =>
        this.db.superAdmin.findUnique({
          where: { email: String(body?.email ?? '') },
          select: { email: true },
        }),
      );
      return row?.email ?? null;
    }
    if (!schoolId) return null;
    return runWithRlsContext({ schoolId, isSuperAdmin: false }, async () => {
      if (role === 'admin') {
        const row = await this.db.admin.findFirst({
          where: { username: String(body?.username ?? ''), school_id: schoolId },
          select: { username: true },
        });
        return row?.username ?? null;
      }
      if (role === 'teacher') {
        const row = await this.db.teachers.findFirst({
          where: { email: String(body?.email ?? ''), school_id: schoolId },
          select: { email: true },
        });
        return row?.email ?? null;
      }
      const id = parseInt(String(body?.login_id ?? ''), 10);
      if (Number.isNaN(id)) return null;
      const row = await this.db.students.findFirst({
        where: { login_id: id, school_id: schoolId },
        select: { login_id: true },
      });
      return row?.login_id.toString() ?? null;
    });
  }
}
