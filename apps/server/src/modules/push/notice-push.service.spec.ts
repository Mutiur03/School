import { jest } from '@jest/globals';

type Fn = (...args: any[]) => Promise<any>;
const db: any = {
  notices: { findMany: jest.fn<Fn>(), updateMany: jest.fn<Fn>() },
  student_enrollments: { findMany: jest.fn<Fn>() },
};
jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: db, rlsTransaction: jest.fn() }));
jest.unstable_mockModule('@/config/redis.js', () => ({ redis: {} }));
const { NoticePushService, noticeText } = await import('./notice-push.service.js');

const push = { devices: jest.fn<Fn>(), send: jest.fn<Fn>(), schoolIsOpen: jest.fn<Fn>() };
const service = new NoticePushService(db, push as any, { enabled: true } as any);
const NOW = new Date('2026-12-23T04:00:00Z');
const notice = (over: Record<string, unknown> = {}) => ({
  id: 9,
  title: 'Winter uniform',
  body: 'From\n 1 January',
  is_public: true,
  for_teachers: false,
  for_classes: [] as number[],
  created_at: new Date('2026-12-23T03:59:30Z'),
  school_id: 7,
  ...over,
});
const teacher = { id: 1, token: 'a', user_role: 'teacher', user_id: 11 };
const six = { id: 2, token: 'b', user_role: 'student', user_id: 21 };
const eight = { id: 3, token: 'c', user_role: 'student', user_id: 22 };

beforeEach(() => {
  jest.resetAllMocks();
  db.notices.updateMany.mockResolvedValue({ count: 1 });
  db.student_enrollments.findMany.mockResolvedValue([
    { student_id: 21, class: 6 },
    { student_id: 22, class: 8 },
    { student_id: 22, class: 6 }, // last year
  ]);
  push.devices.mockResolvedValue([teacher, six, eight]);
  push.schoolIsOpen.mockResolvedValue(true);
});

const sentTo = () => push.send.mock.calls.flatMap((c) => c[1].map((d: any) => d.id));

it('looks only for published notices of the last day that did not go out', async () => {
  db.notices.findMany.mockResolvedValue([]);
  await service.run(NOW);
  expect(db.notices.findMany.mock.calls[0][0].where).toEqual({
    pushed_at: null,
    created_at: { lte: NOW, gt: new Date('2026-12-22T04:00:00Z') },
  });
});

it('sends a public notice to teachers and students, each to their own page', async () => {
  db.notices.findMany.mockResolvedValue([notice()]);
  await service.run(NOW);
  expect(push.send.mock.calls).toEqual([
    [
      7,
      [teacher],
      {
        title: 'Winter uniform',
        body: 'From 1 January',
        url: '/teacher/notices?id=9',
        tag: 'notice-9',
      },
    ],
    [7, [six, eight], expect.objectContaining({ url: '/student/notices?id=9' })],
  ]);
  expect(push.devices).toHaveBeenCalledWith(7, ['teacher', 'student'], 'notices');
});

it('sends an app-only notice to its classes (this year’s class) or teachers alone', async () => {
  db.notices.findMany.mockResolvedValue([notice({ is_public: false, for_classes: [6] })]);
  await service.run(NOW);
  expect(sentTo()).toEqual([2]);

  push.send.mockClear();
  db.notices.findMany.mockResolvedValue([notice({ is_public: false, for_teachers: true })]);
  await service.run(NOW);
  expect(sentTo()).toEqual([1]);
});

it('sends nothing when another process took the notice or the school is locked', async () => {
  db.notices.findMany.mockResolvedValue([notice()]);
  db.notices.updateMany.mockResolvedValueOnce({ count: 0 });
  await service.run(NOW);
  push.schoolIsOpen.mockResolvedValueOnce(false);
  await service.run(NOW);
  expect(push.send).not.toHaveBeenCalled();
});

it('one failing notice does not hold back the next', async () => {
  db.notices.findMany.mockResolvedValue([notice(), notice({ id: 10 })]);
  db.notices.updateMany.mockRejectedValueOnce(new Error('db'));
  await service.run(NOW);
  expect(push.send).toHaveBeenCalledTimes(2);
});

it('shortens a long message and names a PDF-only notice', () => {
  expect(noticeText(null)).toBe('Tap to open the PDF.');
  expect(noticeText('x'.repeat(500))).toHaveLength(200);
});
