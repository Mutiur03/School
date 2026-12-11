import { ValidationPipe } from '@nestjs/common';
import {
  addTeachersSchema,
  changeTeacherPasswordSchema,
  rotateTeachersPasswordsBulkRequestSchema,
  updateHeadMessageSchema,
} from '@school/shared-schemas';
import { TeacherQueryDto } from './dto/teacher-query.dto.js';

const teacher = (over = {}) => ({
  name: 'Rahim Uddin',
  email: 'r@x.test',
  phone: '01700000000',
  designation: 'Teacher',
  address: 'Dhaka',
  ...over,
});

describe('addTeachersSchema', () => {
  it('needs at least one valid teacher', () => {
    expect(addTeachersSchema.safeParse({ teachers: [] }).success).toBe(false);
    expect(addTeachersSchema.safeParse({ teachers: [teacher({ phone: '123' })] }).success).toBe(
      false,
    );
    expect(addTeachersSchema.safeParse({ teachers: [teacher()] }).success).toBe(true);
  });
});

describe('changeTeacherPasswordSchema', () => {
  it('needs the current password and 8+ new characters', () => {
    expect(
      changeTeacherPasswordSchema.safeParse({ currentPassword: 'a', newPassword: 'short' }).success,
    ).toBe(false);
    expect(
      changeTeacherPasswordSchema.safeParse({ currentPassword: '', newPassword: 'long-enough' })
        .success,
    ).toBe(false);
    expect(
      changeTeacherPasswordSchema.safeParse({ currentPassword: 'a', newPassword: 'long-enough' })
        .success,
    ).toBe(true);
  });
});

describe('updateHeadMessageSchema', () => {
  it('every field is optional; teacherId must be a positive integer', () => {
    expect(updateHeadMessageSchema.safeParse({}).success).toBe(true);
    expect(updateHeadMessageSchema.parse({ teacherId: '3', headRole: 'Headmaster' })).toEqual({
      teacherId: 3,
      headRole: 'Headmaster',
    });
    expect(updateHeadMessageSchema.safeParse({ teacherId: 0 }).success).toBe(false);
    expect(updateHeadMessageSchema.safeParse({ headRole: 'x'.repeat(51) }).success).toBe(false);
  });
});

describe('rotateTeachersPasswordsBulkRequestSchema', () => {
  it('needs a teacherIds array', () => {
    expect(rotateTeachersPasswordsBulkRequestSchema.safeParse({ teacherIds: [1] }).success).toBe(
      true,
    );
    expect(rotateTeachersPasswordsBulkRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe('TeacherQueryDto', () => {
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
  const run = (query: object) =>
    pipe.transform(query, { type: 'query', metatype: TeacherQueryDto });

  it('coerces page/limit and keeps search', async () => {
    expect(await run({ page: '2', limit: '50', search: 'ra' })).toMatchObject({
      page: 2,
      limit: 50,
      search: 'ra',
    });
  });

  it('rejects limit above 200, page 0 and unknown keys', async () => {
    await expect(run({ limit: '201' })).rejects.toMatchObject({ status: 400 });
    await expect(run({ page: '0' })).rejects.toMatchObject({ status: 400 });
    await expect(run({ x: '1' })).rejects.toMatchObject({ status: 400 });
  });
});
