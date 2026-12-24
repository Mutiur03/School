import { jest } from '@jest/globals';
import type Redis from 'ioredis';
import type { PrismaClient } from '@/generated/prisma/client.js';
import type { PushService } from '../push/push.service.js';
import { NOTIFICATIONS_CHANNEL } from './notifications.channel.js';

// ESM: mock before importing the service. rlsTransaction just hands the current fake db to the callback.
let currentDb: unknown;
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma: {},
  rlsTransaction: (fn: (tx: unknown) => unknown) => fn(currentDb),
}));
jest.unstable_mockModule('@/config/redis.js', () => ({ redis: {} }));
const { NotificationsService } = await import('./notifications.service.js');

const SCHOOL = 7;
const admin = { id: 3, role: 'admin' };
const BUNDLE = { examId: 12, examName: 'Final', year: 2026, cls: 6, section: 'ALL' };

function setup() {
  const db = {
    notifications: {
      findFirst: jest.fn(async () => null),
      create: jest.fn(async () => ({ id: 1 })),
      findMany: jest.fn(async () => []),
      updateMany: jest.fn(async () => ({ count: 0 })),
      deleteMany: jest.fn(async () => ({ count: 0 })),
      count: jest.fn(async () => 0),
    },
    marksheet_bundles: {
      findUnique: jest.fn(async () => ({ status: 'ready' })),
    },
    marksheet_sessions: {
      findUnique: jest.fn(async () => ({ status: 'ready' })),
    },
  };
  currentDb = db;
  const redis = { publish: jest.fn(async () => 1) };
  const push = {
    devices: jest.fn(async () => [] as object[]),
    schoolIsOpen: jest.fn(async () => true),
    send: jest.fn(async () => 1),
  };
  const service = new NotificationsService(
    db as unknown as PrismaClient,
    redis as unknown as Redis,
    push as unknown as PushService,
  );
  return { db, redis, push, service };
}

describe('NotificationsService', () => {
  it('creates one pending row per user and bundle, and reuses it on a repeat request', async () => {
    const { db, service } = setup();
    await expect(service.requestBundle(SCHOOL, admin, BUNDLE)).resolves.toEqual({
      id: 1,
      created: true,
    });
    expect(db.notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          school_id: SCHOOL,
          user_role: 'admin',
          user_id: 3,
          status: 'pending',
          exam_id: 12,
          class: 6,
          section: 'ALL',
          exam_name: 'Final',
          year: 2026,
        }),
      }),
    );

    db.notifications.findFirst.mockResolvedValueOnce({ id: 9 } as never);
    await expect(service.requestBundle(SCHOOL, admin, BUNDLE)).resolves.toEqual({
      id: 9,
      created: false,
    });
  });

  it('settles every pending request for the bundle and publishes the affected users', async () => {
    const { db, redis, service } = setup();
    db.notifications.findMany.mockResolvedValueOnce([
      { user_role: 'admin', user_id: 3 },
      { user_role: 'teacher', user_id: 3 },
      { user_role: 'admin', user_id: 3 },
    ] as never);

    await service.settleBundle(SCHOOL, 12, 6, 'ALL', { status: 'ready' });

    expect(db.notifications.updateMany).toHaveBeenCalledWith({
      where: {
        school_id: SCHOOL,
        type: 'marksheet_bundle',
        status: 'pending',
        exam_id: 12,
        class: 6,
        section: 'ALL',
      },
      data: { status: 'ready', error: null },
    });
    expect(redis.publish).toHaveBeenCalledWith(
      NOTIFICATIONS_CHANNEL,
      JSON.stringify({
        schoolId: SCHOOL,
        users: [
          { role: 'admin', id: 3 },
          { role: 'teacher', id: 3 },
        ],
      }),
    );
  });

  it('leaves requests pending when the bundle was set back to pending after the job wrote ready', async () => {
    const { db, redis, service } = setup();
    db.notifications.findMany.mockResolvedValueOnce([{ user_role: 'admin', user_id: 3 }] as never);
    db.marksheet_bundles.findUnique.mockResolvedValueOnce({ status: 'pending' } as never);

    await service.settleBundle(SCHOOL, 12, 6, 'ALL', { status: 'ready' });

    expect(db.notifications.updateMany).not.toHaveBeenCalled();
    expect(redis.publish).not.toHaveBeenCalled();
  });

  it('tells the phones of the people who asked, only when it is ready', async () => {
    const { db, push, service } = setup();
    const row = { user_role: 'teacher', user_id: 3, exam_name: 'Final', year: 2026 };
    db.notifications.findMany.mockResolvedValue([row] as never);
    const mine = { id: 1, token: 'a', user_role: 'teacher', user_id: 3 };
    push.devices.mockResolvedValue([mine, { ...mine, id: 2, user_role: 'admin' }]);

    await service.settleBundle(SCHOOL, 12, 8, 'A', { status: 'failed', error: 'boom' });
    expect(push.devices).not.toHaveBeenCalled();

    await service.settleBundle(SCHOOL, 12, 8, 'A', { status: 'ready' });
    expect(push.devices).toHaveBeenCalledWith(SCHOOL, ['admin', 'teacher'], 'marksheets');
    expect(push.send).toHaveBeenCalledWith(SCHOOL, [mine], {
      title: 'Class Eight (A) marksheets are ready',
      body: 'Final 2026. Tap to download.',
      url: '/notification-list',
      tag: 'marksheets-12-8-A',
    });
  });

  it('requests and settles the whole-year PDF per year', async () => {
    const { db, redis, service } = setup();
    const target = {
      school_id: SCHOOL,
      type: 'marksheet_session_year',
      status: 'pending',
      exam_id: 0,
      year: 2026,
      class: 0,
      section: 'ALL',
    };
    await service.requestSessionYear(SCHOOL, admin, 2026);
    expect(db.notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { ...target, user_role: 'admin', user_id: 3, exam_name: 'Session' },
      }),
    );

    db.notifications.findMany.mockResolvedValue([{ user_role: 'admin', user_id: 3 }] as never);
    db.marksheet_sessions.findUnique.mockResolvedValueOnce({ status: 'pending' } as never);
    await service.settleSessionYear(SCHOOL, 2026, { status: 'ready' });
    expect(db.notifications.updateMany).not.toHaveBeenCalled(); // stale again: wait for the next run

    await service.settleSessionYear(SCHOOL, 2026, { status: 'ready' });
    expect(db.notifications.updateMany).toHaveBeenCalledWith({
      where: target,
      data: { status: 'ready', error: null },
    });
    expect(redis.publish).toHaveBeenCalledTimes(1);
  });

  it('pushes the whole-year PDF with its own words, not a class', async () => {
    const { db, push, service } = setup();
    const row = { user_role: 'admin', user_id: 3, exam_name: 'Session', year: 2026 };
    db.notifications.findMany.mockResolvedValue([row] as never);
    const phone = { id: 1, token: 'a', user_role: 'admin', user_id: 3 };
    push.devices.mockResolvedValue([phone]);
    await service.settleSessionYear(SCHOOL, 2026, { status: 'ready' });
    expect(push.send).toHaveBeenCalledWith(SCHOOL, [phone], {
      title: 'All session marksheets are ready',
      body: '2026. Tap to download.',
      url: '/notification-list',
      tag: 'marksheets-session-2026',
    });
  });

  it('does nothing when no request is waiting on the bundle', async () => {
    const { db, redis, service } = setup();
    await service.settleBundle(SCHOOL, 12, 6, 'A', { status: 'failed', error: 'boom' });
    expect(db.notifications.updateMany).not.toHaveBeenCalled();
    expect(redis.publish).not.toHaveBeenCalled();
  });

  it('marks only this user’s unread rows as read, inside the school', async () => {
    const { db, service } = setup();
    db.notifications.updateMany.mockResolvedValueOnce({ count: 2 } as never);
    await expect(service.markAllRead(SCHOOL, admin)).resolves.toBe(2);
    expect(db.notifications.updateMany).toHaveBeenCalledWith({
      where: { school_id: SCHOOL, user_role: 'admin', user_id: 3, read_at: null },
      data: { read_at: expect.any(Date) },
    });
  });
});
