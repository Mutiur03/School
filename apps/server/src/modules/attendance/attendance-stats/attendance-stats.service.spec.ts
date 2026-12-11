import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { AttendanceStatsService } from './attendance-stats.service.js';

type Fn = (args?: any) => Promise<any>;

const enrollments = { findMany: jest.fn<Fn>() };
const attendence = { groupBy: jest.fn<Fn>() };
const smsLogs = { groupBy: jest.fn<Fn>() };
const service = new AttendanceStatsService({
  student_enrollments: enrollments,
  attendence,
  sms_logs: smsLogs,
} as unknown as PrismaClient);

afterEach(() => jest.resetAllMocks());

describe('AttendanceStatsService', () => {
  const q = { date: '2026-03-05', level: 7, section: 'A', year: 2026 };

  it('counts the class by status and SMS outcome, scoped by school_id', async () => {
    enrollments.findMany.mockResolvedValue([{ student_id: 10 }, { student_id: 11 }]);
    attendence.groupBy.mockResolvedValue([
      { status: 'present', _count: { status: 5 } },
      { status: 'run-awayed', _count: { status: 1 } },
    ]);
    smsLogs.groupBy.mockResolvedValue([
      { status: 'sent', _count: { status: 4 } },
      { status: 'failed', _count: { status: 2 } },
    ]);

    await expect(service.findOne(1, q)).resolves.toEqual({
      present: 5,
      absent: 0,
      runAwayed: 1,
      sms: { successful: 4, failed: 2, pending: 0 },
    });
    expect(enrollments.findMany).toHaveBeenCalledWith({
      where: { school_id: 1, class: 7, section: 'A', year: 2026, student: { available: true } },
      select: { student_id: true },
    });
    expect(attendence.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { school_id: 1, date: '2026-03-05', student_id: { in: [10, 11] } },
      _count: { status: true },
    });
    expect(smsLogs.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: {
        school_id: 1,
        category: 'attendance',
        attendance_date: '2026-03-05',
        student_id: { in: [10, 11] },
      },
      _count: { status: true },
    });
  });

  it('returns zeros for an empty class', async () => {
    enrollments.findMany.mockResolvedValue([]);
    attendence.groupBy.mockResolvedValue([]);
    smsLogs.groupBy.mockResolvedValue([]);
    await expect(service.findOne(1, q)).resolves.toEqual({
      present: 0,
      absent: 0,
      runAwayed: 0,
      sms: { successful: 0, failed: 0, pending: 0 },
    });
  });
});
