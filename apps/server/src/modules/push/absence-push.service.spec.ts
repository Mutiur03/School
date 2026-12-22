import { jest } from '@jest/globals';

type Fn = (...args: any[]) => Promise<any>;
const db: any = {
  attendence: { findMany: jest.fn<Fn>(), updateManyAndReturn: jest.fn<Fn>() },
  students: { findMany: jest.fn<Fn>() },
};
jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: db, rlsTransaction: jest.fn() }));
jest.unstable_mockModule('@/config/redis.js', () => ({ redis: {} }));
const { AbsencePushService } = await import('./absence-push.service.js');

const push = { devices: jest.fn<Fn>(), send: jest.fn<Fn>(), schoolIsOpen: jest.fn<Fn>() };
const service = new AbsencePushService(db, push as any, { enabled: true } as any);
// 01:00 on the 24th in Dhaka: the school's day, not UTC's.
const NOW = new Date('2026-12-23T19:00:00Z');
const DUE = {
  date: '2026-12-24',
  status: 'absent',
  pushed_at: null,
  absent_at: { lte: new Date('2026-12-23T18:50:00Z') },
};
const phone = (id: number, user_id: number) => ({
  id,
  token: `t${id}`,
  user_role: 'student',
  user_id,
});

beforeEach(() => {
  jest.resetAllMocks();
  db.attendence.findMany.mockResolvedValue([{ school_id: 7 }]);
  db.attendence.updateManyAndReturn.mockResolvedValue([{ student_id: 21 }, { student_id: 23 }]);
  db.students.findMany.mockResolvedValue([{ id: 21, name: 'Tanvir Ahmed' }]);
  push.devices.mockResolvedValue([phone(1, 21), phone(2, 22)]);
  push.schoolIsOpen.mockResolvedValue(true);
});

it('takes today’s absences that have stood for ten minutes, and marks them told', async () => {
  await service.run(NOW);
  expect(db.attendence.findMany.mock.calls[0][0].where).toEqual(DUE);
  expect(db.attendence.updateManyAndReturn).toHaveBeenCalledWith({
    where: { ...DUE, school_id: 7 },
    data: { pushed_at: NOW },
    select: { student_id: true },
  });
});

it('tells only the absent student’s own phones, by name', async () => {
  await service.run(NOW);
  expect(push.devices).toHaveBeenCalledWith(7, ['student'], 'absences');
  const [school, phones, message] = push.send.mock.calls[0] as [number, any[], (d: any) => object];
  expect([school, phones]).toEqual([7, [phone(1, 21)]]);
  expect(message(phones[0])).toEqual({
    title: 'Tanvir Ahmed was marked absent today',
    body: 'If this is wrong, tell the class teacher.',
    url: '/student/attendance',
    tag: 'absent-2026-12-24',
  });
});

it('stays quiet when every mark was corrected, or the school is locked', async () => {
  db.attendence.updateManyAndReturn.mockResolvedValue([]);
  await service.run(NOW);
  db.attendence.updateManyAndReturn.mockResolvedValue([{ student_id: 21 }]);
  push.schoolIsOpen.mockResolvedValue(false);
  await service.run(NOW);
  expect(push.send).not.toHaveBeenCalled();
});
