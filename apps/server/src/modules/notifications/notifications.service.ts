import { Inject, Injectable, Logger } from '@nestjs/common';
import { classLabel } from '@school/shared-schemas';
import type Redis from 'ioredis';
import { rlsTransaction } from '@/config/prisma.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { REDIS } from '../../common/redis.module.js';
import { PRISMA } from '../../common/prisma.module.js';
import { PushService } from '../push/push.service.js';
import type { PushMessage } from '../push/fcm.client.js';
import {
  SESSION_YEAR_STUDENT_ID,
  marksheetSessionWhere,
} from '../marksheets/cache/marksheet-cache.helpers.js';
import {
  NOTIFICATIONS_CHANNEL,
  type NotificationsChangedMessage,
} from './notifications.channel.js';

export const BUNDLE_NOTIFICATION = 'marksheet_bundle';
/** Every student's session marksheets of a year in one PDF. No exam or class: those hold 0. */
export const SESSION_YEAR_NOTIFICATION = 'marksheet_session_year';
const LIST_SIZE = 30;
/** The app opens its notifications list for this, wherever the bell is (features/push/model.ts). */
const LIST_URL = '/notification-list';

const sessionYearKey = (schoolId: number, year: number) => ({
  school_id: schoolId,
  type: SESSION_YEAR_NOTIFICATION,
  status: 'pending',
  exam_id: 0,
  year,
  class: 0,
  section: 'ALL',
});

type Outcome = { status: 'ready' | 'failed'; error?: string | null };
type RequestKey = {
  school_id: number;
  type: string;
  status: string;
  exam_id: number;
  class: number;
  section: string;
  year?: number;
};

/** What the phone shows, in the same words as the app's own message. */
const readyText = (key: RequestKey, { exam_name, year }: { exam_name: string; year: number }) => {
  if (key.type === SESSION_YEAR_NOTIFICATION) {
    return {
      title: 'All session marksheets are ready',
      body: `${year}. Tap to download.`,
      tag: `marksheets-session-${year}`,
    };
  }
  const { exam_id, class: cls, section } = key;
  return {
    title: `${classLabel(cls)}${section === 'ALL' ? '' : ` (${section})`} marksheets are ready`,
    body: `${exam_name} ${year}. Tap to download.`,
    tag: `marksheets-${exam_id}-${cls}-${section}`,
  };
};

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
  private readonly log = new Logger(NotificationsService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly push: PushService,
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
      type: BUNDLE_NOTIFICATION,
      status: 'pending',
      exam_id: b.examId,
      class: b.cls,
      section: b.section,
    };
    return this.request(user, key, { exam_name: b.examName, year: b.year });
  }

  /** The user asked for the whole-year session PDF; same one-pending-row rule as a bundle. */
  requestSessionYear(schoolId: number, user: NotifyUser, year: number) {
    return this.request(user, sessionYearKey(schoolId, year), { exam_name: 'Session', year });
  }

  /** Is anyone waiting for the whole-year session PDF? */
  async isSessionYearRequested(schoolId: number, year: number): Promise<boolean> {
    return (await this.prisma.notifications.count({ where: sessionYearKey(schoolId, year) })) > 0;
  }

  private async request(
    user: NotifyUser,
    target: RequestKey,
    label: { exam_name: string; year: number },
  ): Promise<{ id: number; created: boolean }> {
    const key = { ...target, user_role: user.role, user_id: user.id };
    const existing = await this.prisma.notifications.findFirst({
      where: key,
      select: { id: true },
    });
    if (existing) return { id: existing.id, created: false };
    const row = await this.prisma.notifications.create({
      data: { ...key, ...label },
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
    outcome: Outcome,
  ): Promise<void> {
    const where = {
      school_id: schoolId,
      type: BUNDLE_NOTIFICATION,
      status: 'pending',
      exam_id: examId,
      class: cls,
      section,
    };
    await this.settle(where, outcome, () =>
      this.prisma.marksheet_bundles.findUnique({
        where: {
          exam_id_class_section_school: {
            school_id: schoolId,
            exam_id: examId,
            class: cls,
            section,
          },
        },
        select: { status: true },
      }),
    );
  }

  /** Worker: the whole-year session PDF reached a final state. */
  settleSessionYear(schoolId: number, year: number, outcome: Outcome): Promise<void> {
    return this.settle(sessionYearKey(schoolId, year), outcome, () =>
      this.prisma.marksheet_sessions.findUnique({
        where: marksheetSessionWhere(schoolId, year, SESSION_YEAR_STUDENT_ID),
        select: { status: true },
      }),
    );
  }

  private async settle(
    where: RequestKey,
    outcome: Outcome,
    current: () => Promise<{ status: string } | null>,
  ): Promise<void> {
    const rows = await this.prisma.notifications.findMany({
      where,
      select: { user_role: true, user_id: true, exam_name: true, year: true },
    });
    if (rows.length === 0) return;
    // A later request or mark edit can set the PDF back to pending after this job wrote ready.
    // Settling then would announce a PDF the download would still answer with "preparing". Leave
    // the rows pending: the next run for this PDF settles them.
    if (outcome.status === 'ready' && (await current())?.status !== 'ready') return;
    await this.prisma.notifications.updateMany({
      where,
      data: { status: outcome.status, error: outcome.error ?? null },
    });
    const users = [...new Map(rows.map((r) => [`${r.user_role}:${r.user_id}`, r])).values()].map(
      (r) => ({ role: r.user_role, id: r.user_id }),
    );
    const msg: NotificationsChangedMessage = { schoolId: where.school_id, users };
    await this.redis.publish(NOTIFICATIONS_CHANNEL, JSON.stringify(msg)).catch(() => undefined);
    if (outcome.status !== 'ready') return;
    await this.pushReady(where.school_id, users, {
      ...readyText(where, rows[0]!),
      url: LIST_URL,
    }).catch((error) => this.log.error('Marksheets ready was not pushed', error));
  }

  /** Same news on their phones, for when the app is closed. */
  private async pushReady(schoolId: number, users: NotifyUser[], message: PushMessage) {
    const devices = await this.push.devices(schoolId, ['admin', 'teacher'], 'marksheets');
    const phones = devices.filter((d) =>
      users.some((u) => u.role === d.user_role && u.id === d.user_id),
    );
    if (!phones.length || !(await this.push.schoolIsOpen(schoolId))) return;
    await this.push.send(schoolId, phones, message);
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
