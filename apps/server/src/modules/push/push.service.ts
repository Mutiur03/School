import { Inject, Injectable, Logger } from '@nestjs/common';
import type { PushDeviceData, PushKind } from '@school/shared-schemas';
import { rlsTransaction } from '@/config/prisma.js';
import { runWithRlsContext } from '@/config/rlsContextStore.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../common/prisma.module.js';
import { BillingService } from '../billing/billing.service.js';
import { FcmClient, type PushMessage } from './fcm.client.js';

const AT_ONCE = 20;

export interface PushOwner {
  schoolId: number;
  role: string;
  userId: number;
  /** auth_sessions family of the sign-in. */
  familyId: string;
}

export type PushDevice = { id: number; token: string; user_role: string; user_id: number };

/** The phones that get push notifications, and sending to them. */
@Injectable()
export class PushService {
  private readonly log = new Logger(PushService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly fcm: FcmClient,
  ) {}

  /**
   * The phone turned notifications on, changed what it wants, or got a new token. One row per
   * sign-in and per token: a token that was used by another person or school moves to this one,
   * which is why this runs outside the school's own RLS scope.
   */
  async register(owner: PushOwner, { token, off }: PushDeviceData) {
    await runWithRlsContext({ isSuperAdmin: true }, () =>
      rlsTransaction(async (tx) => {
        await tx.push_devices.deleteMany({
          where: { OR: [{ token }, { family_id: owner.familyId }] },
        });
        await tx.push_devices.create({
          data: {
            token,
            off_kinds: off,
            user_role: owner.role,
            user_id: owner.userId,
            family_id: owner.familyId,
            school_id: owner.schoolId,
          },
        });
      }),
    );
  }

  /** Notifications were turned off on this phone. */
  async remove(schoolId: number, familyId: string) {
    await this.prisma.push_devices.deleteMany({
      where: { school_id: schoolId, family_id: familyId },
    });
  }

  /** Phones of these roles that want `kind` and are still signed in. Runs in the school's scope. */
  async devices(schoolId: number, roles: string[], kind: PushKind): Promise<PushDevice[]> {
    const rows = await this.prisma.push_devices.findMany({
      where: { school_id: schoolId, user_role: { in: roles }, NOT: { off_kinds: { has: kind } } },
      select: { id: true, token: true, user_role: true, user_id: true, family_id: true },
    });
    if (rows.length === 0) return [];
    // Signed out here, from another device or by a password reset: the family is gone.
    const live = await this.prisma.auth_sessions.findMany({
      where: {
        school_id: schoolId,
        family_id: { in: rows.map((r) => r.family_id) },
        replaced_by: null,
        expires_at: { gt: new Date() },
      },
      select: { family_id: true },
    });
    const families = new Set(live.map((s) => s.family_id));
    const signedIn = rows.filter((r) => families.has(r.family_id));
    const active = await this.activeUsers(schoolId, signedIn);
    return signedIn
      .filter((r) => active.has(`${r.user_role}:${r.user_id}`))
      .map(({ family_id: _family, ...device }) => device);
  }

  /** `role:id` of the people who still have an account: a session outlives a removed teacher. */
  private async activeUsers(schoolId: number, rows: { user_role: string; user_id: number }[]) {
    const idsOf = (role: string) => rows.filter((r) => r.user_role === role).map((r) => r.user_id);
    const where = (role: string) => ({ school_id: schoolId, id: { in: idsOf(role) } });
    const select = { id: true } as const;
    const [admins, teachers, students] = await Promise.all([
      this.prisma.admin.findMany({ where: where('admin'), select }),
      this.prisma.teachers.findMany({ where: { ...where('teacher'), available: true }, select }),
      this.prisma.students.findMany({ where: where('student'), select }),
    ]);
    return new Set([
      ...admins.map((u) => `admin:${u.id}`),
      ...teachers.map((u) => `teacher:${u.id}`),
      ...students.map((u) => `student:${u.id}`),
    ]);
  }

  /**
   * Send to these phones, a few at a time. Forgets phones that no longer have the app. `message` can
   * differ per phone; `about` names the batch in the log.
   */
  async send(
    schoolId: number,
    devices: PushDevice[],
    message: PushMessage | ((device: PushDevice) => PushMessage),
    about = typeof message === 'function' ? 'push' : message.tag,
  ) {
    const gone: number[] = [];
    let sent = 0;
    const queue = [...devices];
    const worker = async () => {
      for (let d = queue.shift(); d; d = queue.shift()) {
        const result = await this.fcm.send(
          d.token,
          typeof message === 'function' ? message(d) : message,
        );
        if (result === 'sent') sent++;
        else if (result === 'gone') gone.push(d.id);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    if (gone.length) {
      await this.prisma.push_devices.deleteMany({
        where: { school_id: schoolId, id: { in: gone } },
      });
    }
    this.log.log(`${about}: sent to ${sent} of ${devices.length} phones`);
    return sent;
  }

  /** A school whose subscription is locked can't open the app, so its phones stay quiet too. */
  async schoolIsOpen(schoolId: number) {
    const access = await BillingService.getAccessForSchool(schoolId).catch(() => null);
    return access !== null && !access.is_locked;
  }
}
