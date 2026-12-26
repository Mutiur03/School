import { ValidationPipe } from '@nestjs/common';
import type { ArgumentMetadata } from '@nestjs/common';
import { attendanceSmsSchema, saveAttendanceSchema } from '@school/shared-schemas';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { AttendanceSheetQueryDto } from './attendance-sheet/dto/attendance-sheet-query.dto.js';
import { AttendanceStatsQueryDto } from './attendance-stats/dto/attendance-stats-query.dto.js';
import { AttendanceQueryDto } from './student-attendance/dto/attendance-query.dto.js';

// Query strings keep class-validator DTOs; same options as the global pipe in bootstrap.ts.
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true });
const query = (value: unknown, metatype: ArgumentMetadata['metatype']) =>
  pipe.transform(value, { type: 'query', metatype });

describe('AttendanceQueryDto', () => {
  it('accepts no filter and coerces numbers', async () => {
    await expect(query({}, AttendanceQueryDto)).resolves.toEqual({});
    await expect(
      query({ month: '9', year: '2026', level: '7', section: 'A' }, AttendanceQueryDto),
    ).resolves.toEqual({ month: 9, year: 2026, level: 7, section: 'A' });
  });

  it.each([
    [{ month: '12' }],
    [{ month: '-1' }],
    [{ year: 'x' }],
    [{ level: '-3' }],
    [{ level: '' }],
    [{ foo: 1 }],
  ])('rejects %j → 400', async (q) => {
    await expect(query(q, AttendanceQueryDto)).rejects.toMatchObject({ status: 400 });
  });
});

describe('AttendanceStatsQueryDto', () => {
  const ok = { date: '2026-03-05', level: '7', section: 'A', year: '2026' };
  it('accepts a full query', async () => {
    await expect(query(ok, AttendanceStatsQueryDto)).resolves.toMatchObject({
      level: 7,
      year: 2026,
    });
  });
  it.each([
    [{ ...ok, date: '05/03/2026' }],
    [{ ...ok, level: undefined }],
    [{ ...ok, level: '13' }],
    [{ date: ok.date }],
  ])('rejects %j → 400', async (q) => {
    await expect(query(q, AttendanceStatsQueryDto)).rejects.toMatchObject({ status: 400 });
  });
});

describe('AttendanceSheetQueryDto', () => {
  const ok = { year: '2026', month: '3', level: '7', section: 'A' };
  it('accepts a sheet query; inline is parsed from true/false/1/0', async () => {
    await expect(query(ok, AttendanceSheetQueryDto)).resolves.toMatchObject({ month: 3 });
    await expect(query({ ...ok, inline: 'false' }, AttendanceSheetQueryDto)).resolves.toMatchObject(
      {
        inline: false,
      },
    );
    await expect(query({ ...ok, inline: '1' }, AttendanceSheetQueryDto)).resolves.toMatchObject({
      inline: true,
    });
  });
  it.each([
    [{ ...ok, month: '0' }],
    [{ ...ok, month: '13' }],
    [{ ...ok, inline: 'maybe' }],
    [{ ...ok, monthIndex: '1' }],
    [{ year: '2026' }],
  ])('rejects %j → 400', async (q) => {
    await expect(query(q, AttendanceSheetQueryDto)).rejects.toMatchObject({ status: 400 });
  });
});

describe('saveAttendanceSchema (POST /attendance)', () => {
  const zod = new ZodBodyPipe(saveAttendanceSchema);
  const record = { studentId: 1, date: '2026-03-05', status: 'present' };
  const sms = { date: '2026-03-05', level: 7, section: ' A ', year: 2026 };

  it('accepts marks alone, or marks with an sms block (section trimmed)', () => {
    expect(zod.transform({ records: [record] })).toEqual({ records: [record] });
    const withBase = {
      records: [
        { ...record, base: null },
        { ...record, base: 'absent' },
      ],
    };
    expect(zod.transform(withBase)).toEqual(withBase);
    expect(zod.transform({ records: [], sms })).toEqual({
      records: [],
      sms: { ...sms, section: 'A' },
    });
  });

  it.each([
    [{}],
    [{ records: 'x' }],
    [{ records: [{ ...record, status: 'late' }] }],
    [{ records: [{ ...record, base: 'late' }] }],
    [{ records: [{ ...record, studentId: '1' }] }],
    [{ records: [{ ...record, date: 'not a date' }] }],
    [{ records: [{ ...record, school_id: 2 }] }],
    [{ records: [record], date: '2026-03-05' }], // legacy flat fields are gone
    [{ records: [record], sms: { ...sms, date: '5-3-2026' } }],
    [{ records: [record], sms: { ...sms, level: 0 } }],
  ])('rejects %j → 400', (body) => {
    expect(() => zod.transform(body)).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe('attendanceSmsSchema (POST /attendance/sms)', () => {
  const zod = new ZodBodyPipe(attendanceSmsSchema);
  it('requires date, level, section and year', () => {
    expect(zod.transform({ date: '2026-03-05', level: 7, section: 'A', year: 2026 })).toBeTruthy();
    expect(() => zod.transform({ date: '2026-03-05', level: 7 })).toThrow();
  });
});
