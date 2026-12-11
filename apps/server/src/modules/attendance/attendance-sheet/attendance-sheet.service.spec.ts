import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;

// ESM: keep R2 (aws sdk + env) out of the unit test.
const getFileBuffer = jest.fn<Fn>();
jest.unstable_mockModule('@/config/r2.js', () => ({
  getFileBuffer,
  headObject: jest.fn(),
  uploadToR2: jest.fn(),
}));
const { AttendanceSheetService } = await import('./attendance-sheet.service.js');
const { ATTENDANCE_SHEET_DESIGN_VERSION, isAttendanceMonthEnded, monthRange } = await import(
  './attendance-sheet.constants.js'
);

const sheets = { upsert: jest.fn<Fn>(), findUnique: jest.fn<Fn>(), update: jest.fn<Fn>() };
const enrollments = { findMany: jest.fn<Fn>() };
const prisma = { attendance_sheets: sheets, student_enrollments: enrollments } as unknown as PrismaClient;
const ensureJobQueued = jest.fn<Fn>();
const processJob = jest.fn<Fn>();
const isCacheFresh = jest.fn<Fn>();
const service = new AttendanceSheetService(
  prisma,
  {} as any,
  { isCacheFresh } as any,
  { ensureJobQueued, processJob } as any,
);

afterEach(() => jest.resetAllMocks());

describe('AttendanceSheetService.invalidate', () => {
  it('flags the school-scoped sheet pending and queues a backfill job', async () => {
    await service.invalidate(1, 2026, 3, 7, 'A');
    expect(sheets.upsert).toHaveBeenCalledWith({
      where: {
        attendance_sheet_scope: { school_id: 1, year: 2026, month: 3, class: 7, section: 'A' },
      },
      create: { school_id: 1, year: 2026, month: 3, class: 7, section: 'A', status: 'pending' },
      update: { status: 'pending', error: null },
    });
    expect(ensureJobQueued).toHaveBeenCalledWith(
      { schoolId: 1, year: 2026, month: 3, class: 7, section: 'A' },
      'att:1:2026:3:7:A',
      2,
    );
  });
});

describe('AttendanceSheetService.invalidateFromRecords', () => {
  it('does nothing for no records', async () => {
    await service.invalidateFromRecords(1, []);
    expect(sheets.upsert).not.toHaveBeenCalled();
  });

  it('with a class hint: one sheet per month touched', async () => {
    await service.invalidateFromRecords(
      1,
      [
        { studentId: 1, date: '2026-03-05' },
        { studentId: 2, date: '2026-03-06' },
        { studentId: 1, date: '2026-04-01' },
      ],
      { level: 7, section: 'A', year: 2026 },
    );
    expect(enrollments.findMany).not.toHaveBeenCalled();
    expect(ensureJobQueued.mock.calls.map((c) => c[1])).toEqual([
      'att:1:2026:3:7:A',
      'att:1:2026:4:7:A',
    ]);
  });

  it('without a hint: resolves class and section from this school\'s enrollments', async () => {
    enrollments.findMany.mockResolvedValue([
      { student_id: 1, year: 2026, class: 8, section: 'B' },
    ]);
    await service.invalidateFromRecords(1, [
      { studentId: 1, date: '2026-03-05' },
      { studentId: 9, date: '2026-03-05' }, // not enrolled: ignored
    ]);
    expect(enrollments.findMany).toHaveBeenCalledWith({
      where: { school_id: 1, student_id: { in: [1, 9] }, year: { in: [2026] } },
      select: { student_id: true, year: true, class: true, section: true },
    });
    expect(ensureJobQueued.mock.calls.map((c) => c[1])).toEqual(['att:1:2026:3:8:B']);
  });
});

describe('AttendanceSheetService.serve', () => {
  it.each([
    [2026, 0, 7, 'A'],
    [2026, 13, 7, 'A'],
    [2026, 3, 7, ''],
  ])('rejects invalid scope %j', async (year, month, cls, section) => {
    await expect(service.serve(1, year, month, cls, section)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('queue mode serves the fresh cache without rendering', async () => {
    sheets.findUnique.mockResolvedValue({
      status: 'ready',
      input_hash: 'h',
      r2_key: 'k',
      design_version: ATTENDANCE_SHEET_DESIGN_VERSION,
    });
    isCacheFresh.mockResolvedValue(true);
    getFileBuffer.mockResolvedValue(Buffer.from('%PDF'));
    const res = await service.serve(1, 2026, 3, 7, 'A', { inline: false });
    expect(res.filename).toBe('attendance_2026-03_class-7-A.pdf');
    expect(isCacheFresh).toHaveBeenCalledWith(1, 2026, 3, 7, 'A', expect.any(Object));
    expect(processJob).not.toHaveBeenCalled();
  });

  it('inline mode always re-renders through processJob, then serves the stored PDF', async () => {
    sheets.findUnique
      .mockResolvedValueOnce({ status: 'ready', error: null }) // post-render status
      .mockResolvedValueOnce({
        status: 'ready',
        input_hash: 'h',
        r2_key: 'k',
        design_version: ATTENDANCE_SHEET_DESIGN_VERSION,
      });
    isCacheFresh.mockResolvedValue(true);
    getFileBuffer.mockResolvedValue(Buffer.from('%PDF'));
    const res = await service.serve(1, 2026, 3, 7, 'A', { inline: true });
    expect(sheets.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { status: 'pending', error: null, attempts: 0 },
      }),
    );
    expect(processJob).toHaveBeenCalledWith(
      { schoolId: 1, year: 2026, month: 3, class: 7, section: 'A' },
      { inline: true },
    );
    expect(res.buffer.toString()).toBe('%PDF');
  });

  it('inline mode surfaces a failed render as a 500', async () => {
    sheets.findUnique.mockResolvedValue({ status: 'failed', error: 'font missing' });
    await expect(service.serve(1, 2026, 3, 7, 'A', { inline: true })).rejects.toMatchObject({
      status: 500,
    });
  });
});

describe('attendance sheet constants', () => {
  it('monthRange covers the whole month incl. leap February', () => {
    expect(monthRange(2026, 3)).toEqual(['2026-03-01', '2026-03-31']);
    expect(monthRange(2024, 2)).toEqual(['2024-02-01', '2024-02-29']);
  });

  it('a month is ended only once the calendar moved past it', () => {
    expect(isAttendanceMonthEnded(2000, 1)).toBe(true);
    expect(isAttendanceMonthEnded(2999, 12)).toBe(false);
  });
});
