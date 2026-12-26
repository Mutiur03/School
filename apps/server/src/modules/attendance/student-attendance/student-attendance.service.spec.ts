import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (args?: any) => Promise<any>;

// Fake Prisma injected through the constructor (and handed to rlsTransaction): no DB, no tenant.
const t = {
  attendence: { findMany: jest.fn<Fn>(), updateMany: jest.fn<Fn>(), createMany: jest.fn<Fn>() },
  students: { count: jest.fn<Fn>() },
  $executeRaw: jest.fn<Fn>(),
};
const prisma = t as unknown as PrismaClient;

// ESM: mock before importing the service.
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma,
  rlsTransaction: (fn: (tx: unknown) => unknown) => fn(prisma),
}));
const { StudentAttendanceService } = await import('./student-attendance.service.js');

const invalidateFromRecords = jest.fn<Fn>();
const send = jest.fn<Fn>();
const service = new StudentAttendanceService(
  prisma,
  { invalidateFromRecords } as any,
  {
    send,
  } as any,
);

beforeEach(() => {
  t.students.count.mockResolvedValue(2);
  t.attendence.findMany.mockResolvedValue([]);
  invalidateFromRecords.mockResolvedValue(undefined);
});
afterEach(() => jest.resetAllMocks());

describe('StudentAttendanceService.findAll', () => {
  it('scopes by school and month range, filters the class by enrollment, trims status', async () => {
    t.attendence.findMany.mockResolvedValue([{ id: 1, status: 'run-awayed ' }]);
    const rows = await service.findAll(1, { month: 1, year: 2026, level: 7, section: 'A' });
    expect(t.attendence.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          school_id: 1,
          date: { gte: '2026-02-01', lte: '2026-02-28' },
          student: { enrollments: { some: { class: 7, section: 'A', year: 2026 } } },
        },
        orderBy: [{ date: 'desc' }, { student_id: 'asc' }],
      }),
    );
    expect(rows).toEqual([{ id: 1, status: 'run-awayed' }]);
  });

  it('year alone matches the date prefix; no filters means the whole school', async () => {
    await service.findAll(1, { year: 2026 });
    expect(t.attendence.findMany.mock.calls[0]![0].where).toEqual({
      school_id: 1,
      date: { startsWith: '2026-' },
    });
    await service.findAll(2, {});
    expect(t.attendence.findMany.mock.calls[1]![0].where).toEqual({ school_id: 2 });
  });
});

describe('StudentAttendanceService.save', () => {
  const records = [
    { studentId: 10, date: '2026-03-05', status: 'present' as const },
    { studentId: 11, date: '2026-03-05', status: 'absent' as const },
  ];

  it('creates new rows with school_id, counts statuses, then refreshes the sheet', async () => {
    const res = await service.save(1, { records });
    expect(t.students.count).toHaveBeenCalledWith({
      where: { school_id: 1, id: { in: [10, 11] } },
    });
    expect(t.attendence.findMany).toHaveBeenCalledWith({
      where: { school_id: 1, student_id: { in: [10, 11] }, date: { in: ['2026-03-05'] } },
    });
    expect(t.attendence.createMany).toHaveBeenCalledWith({
      data: [
        { student_id: 10, date: '2026-03-05', status: 'present', school_id: 1 },
        { student_id: 11, date: '2026-03-05', status: 'absent', school_id: 1 },
      ],
    });
    expect(t.attendence.updateMany).not.toHaveBeenCalled();
    expect(invalidateFromRecords).toHaveBeenCalledWith(
      1,
      [
        { studentId: 10, date: '2026-03-05' },
        { studentId: 11, date: '2026-03-05' },
      ],
      undefined,
    );
    expect(res).toEqual({ processed: 2, present: 1, absent: 1 });
  });

  it('updates existing rows in buckets and re-arms the SMS only when the status changed', async () => {
    t.attendence.findMany.mockResolvedValue([
      { id: 100, student_id: 10, date: '2026-03-05', status: 'present' }, // unchanged
      { id: 101, student_id: 11, date: '2026-03-05', status: 'present' }, // present -> absent
    ]);
    await service.save(1, { records });
    expect(t.attendence.updateMany).toHaveBeenCalledWith({
      where: { school_id: 1, id: { in: [100] } },
      data: { status: 'present' },
    });
    expect(t.attendence.updateMany).toHaveBeenCalledWith({
      where: { school_id: 1, id: { in: [101] } },
      data: { status: 'absent', send_msg: false },
    });
    expect(t.attendence.createMany).not.toHaveBeenCalled();
  });

  describe('marks with the status they started from', () => {
    const date = '2026-03-05';
    const savedNow = (status: string) => {
      t.students.count.mockResolvedValue(1);
      t.attendence.findMany.mockResolvedValue([{ id: 100, student_id: 10, date, status }]);
    };
    const saveOne = (status: 'present' | 'absent', base: 'present' | 'absent' | null) =>
      service.save(1, { records: [{ studentId: 10, date, status, base }] });

    it.each([
      ['present', 'absent', 'run-awayed'],
      ['present', null, 'absent'],
    ] as const)('marked %s from %s, now %s: left alone and reported', async (mine, base, now) => {
      savedNow(now);
      expect(await saveOne(mine, base)).toEqual({
        processed: 0,
        present: 0,
        absent: 0,
        conflicts: [10],
      });
      expect(t.attendence.updateMany).not.toHaveBeenCalled();
      expect(t.attendence.createMany).not.toHaveBeenCalled();
    });

    it('saves when nobody else changed it', async () => {
      savedNow('absent');
      expect(await saveOne('present', 'absent')).toEqual({ processed: 1, present: 1, absent: 0 });
      expect(t.attendence.updateMany).toHaveBeenCalledWith({
        where: { school_id: 1, id: { in: [100] } },
        data: { status: 'present', send_msg: false },
      });
    });

    it('a student not marked here keeps what someone else saved, without a new text', async () => {
      savedNow('present');
      expect(await saveOne('absent', 'absent')).toEqual({ processed: 1, present: 1, absent: 0 });
      expect(t.attendence.updateMany).toHaveBeenCalledWith({
        where: { school_id: 1, id: { in: [100] } },
        data: { status: 'present' },
      });
    });

    it('a student nobody marked is stored as sent', async () => {
      t.students.count.mockResolvedValue(1);
      await saveOne('absent', 'absent');
      expect(t.attendence.createMany).toHaveBeenCalledWith({
        data: [{ student_id: 10, date, status: 'absent', school_id: 1 }],
      });
    });
  });

  it('last write wins for a repeated student and day', async () => {
    t.students.count.mockResolvedValue(1);
    await service.save(1, {
      records: [
        { studentId: 10, date: '2026-03-05', status: 'present' },
        { studentId: 10, date: '2026-03-05', status: 'absent' },
      ],
    });
    expect(t.attendence.createMany).toHaveBeenCalledWith({
      data: [{ student_id: 10, date: '2026-03-05', status: 'absent', school_id: 1 }],
    });
  });

  it('rejects students that are not in the school', async () => {
    t.students.count.mockResolvedValue(1);
    await expect(service.save(1, { records })).rejects.toBeInstanceOf(BadRequestException);
    expect(t.attendence.createMany).not.toHaveBeenCalled();
  });

  const sms = { date: '2026-03-05', level: 7, section: 'A', year: 2026 };

  it('with sms: hints the class to the sheet refresh and returns the SMS result', async () => {
    send.mockResolvedValue({ successful: 2, failed: 0, total: 2 });
    const res = await service.save(1, { records, sms });
    expect(invalidateFromRecords).toHaveBeenCalledWith(1, expect.any(Array), {
      level: 7,
      section: 'A',
      year: 2026,
    });
    expect(send).toHaveBeenCalledWith(1, sms);
    expect(res).toEqual({
      processed: 2,
      present: 1,
      absent: 1,
      sms: { successful: 2, failed: 0, total: 2 },
      smsError: null,
    });
  });

  it('with sms: a failed SMS is reported, not thrown (the marks are already saved)', async () => {
    send.mockRejectedValue(new Error('Insufficient SMS balance.'));
    const res = await service.save(1, { records, sms });
    expect(res).toMatchObject({ processed: 2, sms: null, smsError: 'Insufficient SMS balance.' });
  });

  it('a failing sheet refresh never fails the save', async () => {
    invalidateFromRecords.mockRejectedValue(new Error('redis down'));
    await expect(service.save(1, { records })).resolves.toMatchObject({ processed: 2 });
  });
});
