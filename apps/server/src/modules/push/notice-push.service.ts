import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { runWithRlsContext } from '@/config/rlsContextStore.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../common/prisma.module.js';
import { canSee } from '../notice/notice.service.js';
import { FcmClient } from './fcm.client.js';
import { PushService, type PushDevice } from './push.service.js';

const EVERY_MS = 60 * 1000;
/** Older notices are never announced, e.g. after push was off for a while. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const BODY_MAX = 200;

type Notice = {
  id: number;
  title: string;
  body: string | null;
  is_public: boolean;
  for_teachers: boolean;
  for_classes: number[];
  created_at: Date;
  school_id: number;
};

/** First words of the message, on one line. A notice can be a PDF alone. */
export const noticeText = (body: string | null) => {
  const text = body?.replace(/\s+/g, ' ').trim();
  if (!text) return 'Tap to open the PDF.';
  return text.length > BODY_MAX ? `${text.slice(0, BODY_MAX - 1).trimEnd()}…` : text;
};

/**
 * Announces notices on people's phones. Looks every minute for notices whose publish time has come,
 * so a scheduled notice needs nothing extra. Runs in the worker process (worker.ts calls start()).
 */
@Injectable()
export class NoticePushService implements OnModuleDestroy {
  private readonly log = new Logger(NoticePushService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly push: PushService,
    private readonly fcm: FcmClient,
  ) {}

  start() {
    if (!this.fcm.enabled) {
      this.log.log('FCM_SERVICE_ACCOUNT_BASE64 is not set: no push notifications');
      return;
    }
    this.timer = setInterval(() => void this.run(), EVERY_MS);
    void this.run();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async run(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      for (const notice of await this.due(now)) {
        await this.announce(notice, now).catch((error) =>
          this.log.error(`Notice ${notice.id} was not announced`, error),
        );
      }
    } catch (error) {
      this.log.error('Looking for notices to announce failed', error);
    } finally {
      this.running = false;
    }
  }

  private due(now: Date): Promise<Notice[]> {
    return runWithRlsContext(
      { isSuperAdmin: true },
      async () =>
        await this.prisma.notices.findMany({
          where: {
            pushed_at: null,
            created_at: { lte: now, gt: new Date(now.getTime() - MAX_AGE_MS) },
          },
          orderBy: { created_at: 'asc' },
          select: {
            id: true,
            title: true,
            body: true,
            is_public: true,
            for_teachers: true,
            for_classes: true,
            created_at: true,
            school_id: true,
          },
        }),
    );
  }

  private announce(notice: Notice, now: Date) {
    const schoolId = notice.school_id;
    return runWithRlsContext({ schoolId, isSuperAdmin: false }, async () => {
      // Marked first: a crash halfway then misses some phones, but nobody hears twice.
      const { count } = await this.prisma.notices.updateMany({
        where: { id: notice.id, school_id: schoolId, pushed_at: null },
        data: { pushed_at: now },
      });
      if (count === 0 || !(await this.push.schoolIsOpen(schoolId))) return;

      const devices = await this.audience(notice, now);
      for (const role of ['teacher', 'student']) {
        const phones = devices.filter((d) => d.user_role === role);
        if (!phones.length) continue;
        await this.push.send(schoolId, phones, {
          title: notice.title,
          body: noticeText(notice.body),
          url: `/${role}/notices?id=${notice.id}`,
          tag: `notice-${notice.id}`,
        });
      }
    });
  }

  /** The same people who can read it in the app. Admins write the notices, so they get none. */
  private async audience(notice: Notice, now: Date): Promise<PushDevice[]> {
    const devices = await this.push.devices(notice.school_id, ['teacher', 'student'], 'notices');
    const classes = new Map<number, number>();
    if (!notice.is_public && notice.for_classes.length) {
      const enrollments = await this.prisma.student_enrollments.findMany({
        where: {
          school_id: notice.school_id,
          student_id: {
            in: devices.filter((d) => d.user_role === 'student').map((d) => d.user_id),
          },
        },
        orderBy: [{ year: 'desc' }, { class: 'desc' }],
        select: { student_id: true, class: true },
      });
      // First one wins: the latest enrollment, as in NoticeService.
      for (const e of enrollments) {
        if (!classes.has(e.student_id)) classes.set(e.student_id, e.class);
      }
    }
    return devices.filter((d) =>
      canSee(notice, { role: d.user_role, id: d.user_id }, classes.get(d.user_id) ?? null, now),
    );
  }
}
