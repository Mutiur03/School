import { ValidationPipe } from '@nestjs/common';
import type { ArgumentMetadata } from '@nestjs/common';
import {
  deleteStudentsBulkRequestSchema,
  studentChangePasswordSchema,
  studentImageSchema,
  updateAcademicSchema,
  updateStudentSchema,
} from '@school/shared-schemas';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import { StudentQueryDto, StudentAttendanceQueryDto, toListFilters } from './student-query.dto.js';

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true });
const query = (v: unknown, metatype: ArgumentMetadata['metatype']) =>
  pipe.transform(v, { type: 'query', metatype });

describe('StudentQueryDto', () => {
  it.each([
    [{}],
    [{ year: 'x' }],
    [{ year: 2026, sort: 'bogus' }],
    [{ year: 2026, page: 0 }],
    [{ year: 2026, x: 1 }],
  ])('rejects %j', async (q) => {
    await expect(query(q, StudentQueryDto)).rejects.toMatchObject({ status: 400 });
  });

  it('accepts filters and splits comma lists', async () => {
    const q = (await query(
      {
        year: '2026',
        page: '2',
        levels: '6, 7,x',
        fourthSubjects: '3,none,abc',
        activeOnly: 'true',
      },
      StudentQueryDto,
    )) as StudentQueryDto;
    expect(q).toMatchObject({ year: 2026, page: 2 });
    expect(toListFilters(q)).toMatchObject({
      levels: [6, 7],
      fourthSubjects: ['3', 'none'],
      activeOnly: true,
    });
  });

  it('attendance query needs a year, month is 0-based', async () => {
    await expect(query({ month: 1 }, StudentAttendanceQueryDto)).rejects.toMatchObject({
      status: 400,
    });
    await expect(query({ year: 2026, month: -1 }, StudentAttendanceQueryDto)).rejects.toMatchObject(
      {
        status: 400,
      },
    );
  });
});

describe('zod bodies', () => {
  const bad = (schema: any, body: unknown) => () => new ZodBodyPipe(schema).transform(body);
  it('bulk delete: non-empty, unique ids', () => {
    expect(bad(deleteStudentsBulkRequestSchema, { studentIds: [] })).toThrow();
    expect(bad(deleteStudentsBulkRequestSchema, { studentIds: [1, 1] })).toThrow();
    expect(
      new ZodBodyPipe(deleteStudentsBulkRequestSchema).transform({ studentIds: ['2'] }),
    ).toEqual({
      studentIds: [2],
    });
  });
  it('partial updates keep only the sent keys; empty is rejected', () => {
    expect(new ZodBodyPipe(updateStudentSchema).transform({ available: false })).toEqual({
      available: false,
    });
    expect(bad(updateStudentSchema, {})).toThrow();
    expect(bad(updateAcademicSchema, {})).toThrow();
  });
  it('image key and password change', () => {
    expect(bad(studentImageSchema, {})).toThrow();
    expect(bad(studentImageSchema, { key: 'k', extra: 1 })).toThrow();
    expect(
      bad(studentChangePasswordSchema, { currentPassword: 'a', newPassword: 'short' }),
    ).toThrow();
    expect(
      new ZodBodyPipe(studentChangePasswordSchema).transform({
        currentPassword: 'a',
        newPassword: 'long-enough',
      }),
    ).toBeTruthy();
  });
});
