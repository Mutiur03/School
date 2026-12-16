import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { rlsTransaction } from '@/config/prisma.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { REDIS } from '../../common/redis.module.js';
import { PRISMA } from '../../common/prisma.module.js';
import {
  NOTIFICATIONS_CHANNEL,
  type NotificationsChangedMessage,
} from './notifications.channel.js';

export const BUNDLE_NOTIFICATION = 'marksheet_bundle';
const LIST_SIZE = 30;

export type NotifyUser = { id: number; role: string };
export type BundleRequest = {
  examId: number;
  examName: string;
  year: number;
  cls: number;
  section: string;
};

const select = {
  id: true,
  type: true,
  status: true,
  exam_id: true,
  exam_name: true,
  year: true,
  class: true,
  section: true,
  error: true,
  read_at: true,
  created_at: true,
} as const;

@Injectable()
export class NotificationsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /**
   * The user asked for a bundle. One pending row per user + bundle, so a repeated click while
   * the job runs reuses the row. `created` tells the caller whether it owns the row.
   */
  // ponytail: a double click racing the first insert can create two rows; both settle, harmless.
  async requestBundle(
    schoolId: number,
    user: NotifyUser,
    b: BundleRequest,
  ): Promise<{ id: number; created: boolean }> {
    const key = {
      school_id: schoolId,
      user_role: user.role,
      user_id: user.id,
      type: BUNDLE_NOTIFICATION,
      status: 'pending',
      exam_id: b.examId,
      class: b.cls,
      section: b.section,
    };
    const existing = await this.prisma.notifications.findFirst({
      where: key,
      select: { id: true },
    });
    if (existing) return { id: existing.id, created: false };
    const row = await this.prisma.notifications.create({
      data: { ...key, exam_name: b.examName, year: b.year },
      select: { id: true },
    });
    return { id: row.id, created: true };
  }

  /** The request was answered inline, so no notification is wanted. */
  async discardRequest(id: number): Promise<void> {
    await this.prisma.notifications.deleteMany({ where: { id, status: 'pending' } });
  }

  /**
   * Worker: a bundle reached a final state. Settles every pending request for it and tells those
   * users' open sockets. Runs inside the worker's RLS context.
   */
  async settleBundle(
    schoolId: number,
    examId: number,
    cls: number,
    section: string,
    outcome: { status: 'ready' | 'failed'; error?: string | null },
  ): Promise<void> {
    const where = {
      school_id: schoolId,
      type: BUNDLE_NOTIFICATION,
      status: 'pending',
      exam_id: examId,
      class: cls,
      section,
    };
    const rows = await this.prisma.notifications.findMany({
      where,
      select: { user_role: true, user_id: true },
    });
    if (rows.length === 0) return;
    // A later request or mark edit can set the bundle back to pending after this job wrote ready.
    // Settling then would announce a PDF the download would still answer with "preparing". Leave
    // the rows pending: the next run for this bundle settles them.
    if (outcome.status === 'ready') {
      const bundle = await this.prisma.marksheet_bundles.findUnique({
        where: {
          exam_id_class_section_school: {
            school_id: schoolId,
            exam_id: examId,
            class: cls,
            section,
          },
        },
        select: { status: true },
      });
      if (bundle?.status !== 'ready') return;
    }
    await this.prisma.notifications.updateMany({
      where,
      data: { status: outcome.status, error: outcome.error ?? null },
    });
    const users = [...new Map(rows.map((r) => [`${r.user_role}:${r.user_id}`, r])).values()].map(
      (r) => ({ role: r.user_role, id: r.user_id }),
    );
    const msg: NotificationsChangedMessage = { schoolId, users };
    await this.redis.publish(NOTIFICATIONS_CHANNEL, JSON.stringify(msg)).catch(() => undefined);
  }

  /** The user's latest notifications plus the unread count (settled rows the user has not opened). */
  async snapshot(schoolId: number, user: NotifyUser) {
    const owner = { school_id: schoolId, user_role: user.role, user_id: user.id };
    // One transaction for both queries: RLS setup + BEGIN/COMMIT run once, not per query.
    const [items, unread] = await rlsTransaction((tx) =>
      Promise.all([
        tx.notifications.findMany({
          where: owner,
          orderBy: { id: 'desc' },
          take: LIST_SIZE,
          select,
        }),
        tx.notifications.count({
          where: { ...owner, read_at: null, status: { not: 'pending' } },
        }),
      ]),
    );
    return { items, unread };
  }

  /** Opening the list marks everything seen. Returns how many rows changed. */
  async markAllRead(schoolId: number, user: NotifyUser): Promise<number> {
    const res = await this.prisma.notifications.updateMany({
      where: {
        school_id: schoolId,
        user_role: user.role,
        user_id: user.id,
        read_at: null,
      },
      data: { read_at: new Date() },
    });
    return res.count;
  }
}
