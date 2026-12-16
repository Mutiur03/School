import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (args?: any) => Promise<any>;

const enrollments = { findMany: jest.fn<Fn>() };
const attendence = { findMany: jest.fn<Fn>() };
const holidays = { findFirst: jest.fn<Fn>() };
const gallery = { count: jest.fn<Fn>() };
const school = { findUnique: jest.fn<Fn>() };
const prisma = {
  student_enrollments: enrollments,
  attendence,
  holidays,
  gallery,
  school,
} as unknown as PrismaClient;

// ESM: mock before importing the service. rlsTransaction just hands the fake client to the callback.
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma,
  rlsTransaction: (fn: (tx: unknown) => unknown) => fn(prisma),
}));
const { DashboardAttentionService, schoolToday } = await import('./dashboard-attention.service.js');
const service = new DashboardAttentionService();

// 2026-03-05 20:30 UTC is already 2026-03-06 in Dhaka (UTC+6).
const NOW = new Date('2026-03-05T20:30:00Z');

afterEach(() => jest.resetAllMocks());

describe('schoolToday', () => {
  it('uses the Dhaka calendar day', () => {
    expect(schoolToday(NOW)).toBe('2026-03-06');
  });
});

describe('DashboardAttentionService', () => {
  it('lists class/sections with no attendance today, scoped by school_id', async () => {
    enrollments.findMany.mockResolvedValue([
      { student_id: 1, class: 7, section: 'B' },
      { student_id: 2, class: 6, section: 'A' },
      { student_id: 3, class: 6, section: 'A' },
      { student_id: 4, class: 7, section: 'A' },
      { student_id: 5, class: 6, section: 'B' },
    ]);
    attendence.findMany.mockResolvedValue([{ student_id: 3 }, { student_id: 5 }]);
    holidays.findFirst.mockResolvedValue(null);
    gallery.count.mockResolvedValue(7);
    school.findUnique.mockResolvedValue({ weeklyOffDays: [0] });

    await expect(service.get(4, NOW)).resolves.toEqual({
      date: '2026-03-06',
      holiday: null,
      weeklyOff: null,
      attendance: {
        classes: 4,
        marked: 2,
        missing: [
          { level: 7, section: 'A' },
          { level: 7, section: 'B' },
        ],
      },
      galleryPending: 7,
    });
    expect(enrollments.findMany).toHaveBeenCalledWith({
      where: { school_id: 4, year: 2026, student: { available: true } },
      select: { student_id: true, class: true, section: true },
    });
    expect(attendence.findMany).toHaveBeenCalledWith({
      where: { school_id: 4, date: '2026-03-06' },
      select: { student_id: true },
      distinct: ['student_id'],
    });
    expect(holidays.findFirst).toHaveBeenCalledWith({
      where: { school_id: 4, start_date: { lte: '2026-03-06' }, end_date: { gte: '2026-03-06' } },
      select: { title: true },
    });
    expect(gallery.count).toHaveBeenCalledWith({ where: { school_id: 4, status: 'pending' } });
    expect(school.findUnique).toHaveBeenCalledWith({
      where: { id: 4 },
      select: { weeklyOffDays: true },
    });
  });

  it('reports a holiday when nobody is enrolled', async () => {
    enrollments.findMany.mockResolvedValue([]);
    attendence.findMany.mockResolvedValue([]);
    holidays.findFirst.mockResolvedValue({ title: null });
    gallery.count.mockResolvedValue(0);
    school.findUnique.mockResolvedValue({ weeklyOffDays: [0] });

    await expect(service.get(4, NOW)).resolves.toEqual({
      date: '2026-03-06',
      holiday: 'Holiday',
      weeklyOff: null,
      attendance: { classes: 0, marked: 0, missing: [] },
      galleryPending: 0,
    });
  });

  it('names the weekly off day, falling back to Friday and Saturday for a missing school', async () => {
    enrollments.findMany.mockResolvedValue([]);
    attendence.findMany.mockResolvedValue([]);
    holidays.findFirst.mockResolvedValue(null);
    gallery.count.mockResolvedValue(0);
    school.findUnique.mockResolvedValue(null);

    // 2026-03-06 is a Friday.
    await expect(service.get(4, NOW)).resolves.toMatchObject({
      holiday: null,
      weeklyOff: 'Friday',
    });
  });

  it("follows the school's own off days", async () => {
    enrollments.findMany.mockResolvedValue([]);
    attendence.findMany.mockResolvedValue([]);
    holidays.findFirst.mockResolvedValue(null);
    gallery.count.mockResolvedValue(0);
    school.findUnique.mockResolvedValue({ weeklyOffDays: [4, 5] });

    await expect(service.get(4, NOW)).resolves.toMatchObject({ weeklyOff: 'Friday' });
    school.findUnique.mockResolvedValue({ weeklyOffDays: [6] });
    await expect(service.get(4, NOW)).resolves.toMatchObject({ weeklyOff: null });
  });
});
