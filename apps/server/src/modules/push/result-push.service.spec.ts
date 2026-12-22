import { jest } from '@jest/globals';

type Fn = (...args: any[]) => Promise<any>;
const db: any = {
  exams: { findMany: jest.fn<Fn>(), updateMany: jest.fn<Fn>() },
  student_enrollments: { findMany: jest.fn<Fn>() },
};
jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: db, rlsTransaction: jest.fn() }));
jest.unstable_mockModule('@/config/redis.js', () => ({ redis: {} }));
const { ResultPushService } = await import('./result-push.service.js');

const push = { devices: jest.fn<Fn>(), send: jest.fn<Fn>(), schoolIsOpen: jest.fn<Fn>() };
const service = new ResultPushService(db, push as any, { enabled: true } as any);
const NOW = new Date('2026-12-23T04:00:00Z');
const exam = { id: 5, exam_name: 'Half Yearly', exam_year: 2026, levels: [6, 7], school_id: 7 };
const phone = (id: number, user_id: number) => ({
  id,
  token: `t${id}`,
  user_role: 'student',
  user_id,
});

beforeEach(() => {
  jest.resetAllMocks();
  db.exams.findMany.mockResolvedValue([exam]);
  db.exams.updateMany.mockResolvedValue({ count: 1 });
  db.student_enrollments.findMany.mockResolvedValue([{ student_id: 21 }]);
  push.devices.mockResolvedValue([phone(1, 21), phone(2, 21), phone(3, 22)]);
  push.schoolIsOpen.mockResolvedValue(true);
});

it('looks for results published in the last day that were not announced', async () => {
  db.exams.findMany.mockResolvedValue([]);
  await service.run(NOW);
  expect(db.exams.findMany.mock.calls[0][0].where).toEqual({
    visible: true,
    pushed_at: null,
    published_at: { gt: new Date('2026-12-22T04:00:00Z') },
  });
});

it('tells the students who have marks in it, with no marks in the text', async () => {
  await service.run(NOW);
  expect(db.student_enrollments.findMany.mock.calls[0][0].where).toEqual({
    school_id: 7,
    year: 2026,
    class: { in: [6, 7] },
    student_id: { in: [21, 21, 22] },
    marks: { some: { exam_id: 5 } },
  });
  expect(push.send.mock.calls).toEqual([
    [
      7,
      [phone(1, 21), phone(2, 21)],
      {
        title: 'Half Yearly results are out',
        body: 'Tap to see your result.',
        url: '/student/results/Half%20Yearly?year=2026',
        tag: 'exam-5',
      },
    ],
  ]);
});

it('stays quiet when it was hidden or announced meanwhile, or the school is locked', async () => {
  db.exams.updateMany.mockResolvedValue({ count: 0 });
  await service.run(NOW);
  db.exams.updateMany.mockResolvedValue({ count: 1 });
  push.schoolIsOpen.mockResolvedValue(false);
  await service.run(NOW);
  expect(push.send).not.toHaveBeenCalled();
});
