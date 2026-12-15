import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { AttendanceTodayService, attendanceToday } from './attendance-today.service.js';

type Fn = (args?: any) => Promise<any>;

const enrollments = { findMany: jest.fn<Fn>() };
const attendence = { findMany: jest.fn<Fn>() };
const service = new AttendanceTodayService({
  student_enrollments: enrollments,
  attendence,
} as unknown as PrismaClient);

// 2026-03-05 20:30 UTC is already 2026-03-06 in Dhaka (UTC+6).
const NOW = new Date('2026-03-05T20:30:00Z');

afterEach(() => jest.resetAllMocks());

describe('attendanceToday', () => {
  it('uses the Dhaka calendar day', () => {
    expect(attendanceToday(NOW)).toBe('2026-03-06');
  });
});

describe('AttendanceTodayService', () => {
  it('marks each class/section done when any of its students has a mark today', async () => {
    enrollments.findMany.mockResolvedValue([
      { student_id: 1, class: 7, section: 'B' },
      { student_id: 2, class: 6, section: 'A' },
      { student_id: 3, class: 6, section: 'A' },
      { student_id: 4, class: -2, section: '' },
      { student_id: 5, class: 9, section: 'Science ' },
    ]);
    attendence.findMany.mockResolvedValue([{ student_id: 3 }, { student_id: 4 }]);

    await expect(service.get(4, NOW)).resolves.toEqual({
      date: '2026-03-06',
      classes: [
        { level: -2, section: '', done: true },
        { level: 6, section: 'A', done: true },
        { level: 7, section: 'B', done: false },
        { level: 9, section: 'Science', done: false },
      ],
    });
    expect(enrollments.findMany).toHaveBeenCalledWith({
      where: { school_id: 4, year: 2026, student: { available: true } },
      select: { student_id: true, class: true, section: true },
    });
    expect(attendence.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { school_id: 4, date: '2026-03-06', student_id: { in: [1, 2, 3, 4, 5] } },
      }),
    );
  });

  it('skips the marks query when nobody is enrolled', async () => {
    enrollments.findMany.mockResolvedValue([]);
    await expect(service.get(4, NOW)).resolves.toEqual({ date: '2026-03-06', classes: [] });
    expect(attendence.findMany).not.toHaveBeenCalled();
  });
});
