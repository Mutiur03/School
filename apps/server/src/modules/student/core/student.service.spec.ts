import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (args?: any) => Promise<any>;

jest.unstable_mockModule('@/config/prisma.js', () => ({ prisma: {} }));
jest.unstable_mockModule('@/config/env.js', () => ({ env: {} }));
jest.unstable_mockModule('@/utils/email.service.js', () => ({ default: {} }));
const { StudentService } = await import('./student.service.js');

const enrollments = { count: jest.fn<Fn>(), findMany: jest.fn<Fn>(), groupBy: jest.fn<Fn>() };
const students = {
  findMany: jest.fn<Fn>(),
  findFirstOrThrow: jest.fn<Fn>(),
  update: jest.fn<Fn>(),
  delete: jest.fn<Fn>(),
  deleteMany: jest.fn<Fn>(),
};
const attendence = { findMany: jest.fn<Fn>() };
// $transaction([...]) receives already-started queries.
const prisma = {
  student_enrollments: enrollments,
  students,
  attendence,
  $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
} as unknown as PrismaClient;
const service = new StudentService(prisma);

const student = { id: 5, login_id: 260101n, name: 'Rahim', password: 'hash', has_stipend: false };
const enrollment = { id: 50, class: 6, section: 'A', roll: 1, year: 2026 };

afterEach(() => jest.resetAllMocks());

describe('StudentService.getStudentsPaginated', () => {
  beforeEach(() => {
    enrollments.count.mockResolvedValue(45);
    enrollments.findMany.mockResolvedValue([]);
    enrollments.groupBy.mockResolvedValue([]);
  });

  it.each([
    [{ page: 0, limit: 0 }, { page: 1, limit: 20, totalPages: 3 }, 0],
    [{ page: 2.7, limit: 10 }, { page: 2, limit: 10, totalPages: 5 }, 10],
    [{ page: 1, limit: 999 }, { page: 1, limit: 200, totalPages: 1 }, 0],
    [{}, { page: 1, limit: 20, totalPages: 3 }, 0],
  ])('pagination %j', async (input, meta, skip) => {
    const out = await service.getStudentsPaginated(7, { year: 2026, ...input });
    expect(out.meta).toMatchObject({ total: 45, ...meta });
    expect(enrollments.findMany.mock.calls[0][0]).toMatchObject({ skip, take: meta.limit });
  });

  it('every query is scoped to the school and year', async () => {
    await service.getStudentsPaginated(7, { year: 2026, search: ' rahim ', religion: 'islam' });
    for (const call of [...enrollments.count.mock.calls, enrollments.findMany.mock.calls[0]]) {
      expect(call[0].where.school_id ?? call[0].where.AND?.[0].school_id).toBe(7);
    }
    const where = enrollments.findMany.mock.calls[0][0].where;
    expect(where.student).toEqual({ religion: { equals: 'islam', mode: 'insensitive' } });
    expect(where.AND).toEqual([
      {
        OR: [
          {
            student: {
              OR: [
                { name: { contains: 'rahim', mode: 'insensitive' } },
                { father_name: { contains: 'rahim', mode: 'insensitive' } },
                { father_phone: { contains: 'rahim', mode: 'insensitive' } },
                { mother_phone: { contains: 'rahim', mode: 'insensitive' } },
              ],
            },
          },
        ],
      },
    ]);
  });

  it('a short number also matches the roll; status and stipend filters', async () => {
    await service.getStudentsPaginated(7, {
      year: 2026,
      search: '12',
      status: 'left',
      stipendOnly: true,
    });
    const where = enrollments.findMany.mock.calls[0][0].where;
    expect(where.AND).toEqual([
      { student: { available: false } },
      { student: { has_stipend: true } },
      { OR: [{ student: expect.any(Object) }, { roll: 12 }] },
    ]);
  });

  it('result filter: one chip per year-end result', async () => {
    await service.getStudentsPaginated(7, { year: 2026, result: 'Pending' });
    expect(enrollments.findMany.mock.calls[0][0].where.AND).toEqual([
      { status: { notIn: ['Passed', 'Graduated', 'Failed'] } },
    ]);
    enrollments.findMany.mockClear();
    await service.getStudentsPaginated(7, { year: 2026, result: 'Changed' });
    expect(enrollments.findMany.mock.calls[0][0].where.AND).toEqual([
      { OR: [{ result_manual: true }, { result_held: true }, { release_batch: { gt: 0 } }] },
    ]);
  });

  it('classCounts counts students per class and section this session', async () => {
    enrollments.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { class: 9, section: 'B', roll: 1, fourth_subject: null },
      { class: 6, section: 'A', roll: 1, fourth_subject: null },
      { class: 9, section: 'B', roll: 2, fourth_subject: null },
    ]);
    const out = await service.getStudentsPaginated(7, { year: 2026 });
    enrollments.groupBy.mockResolvedValue([{ class: 9, section: 'B', _count: { _all: 2 } }]);
    const again = await service.getStudentsPaginated(7, { year: 2026 });
    expect(again.meta.groupCounts).toEqual([{ class: 9, section: 'B', count: 2 }]);
    expect(out.meta.classCounts).toEqual([
      { class: 6, section: 'A', count: 1 },
      { class: 9, section: 'B', count: 2 },
    ]);
  });

  it('searchBy=name skips the phone columns; multi filters beat the single ones', async () => {
    await service.getStudentsPaginated(7, {
      year: 2026,
      search: 'ra',
      searchBy: 'name',
      level: 9,
      levels: [6, 7],
      sections: [' b '],
      fourthSubjects: ['3', 'none'],
      activeOnly: true,
    });
    const where = enrollments.findMany.mock.calls[0][0].where;
    expect(where.AND[1].OR).toEqual([
      { student: { OR: [{ name: { contains: 'ra', mode: 'insensitive' } }] } },
    ]);
    expect(where).toMatchObject({
      class: { in: [6, 7] },
      section: { in: ['B'] },
      OR: [{ fourth_subject_id: { in: [3] } }, { fourth_subject_id: null }],
    });
    expect(where.AND[0]).toEqual({ student: { available: true } });
  });

  it('rows merge enrollment + student without the password; login_id is a string', async () => {
    enrollments.findMany
      .mockResolvedValueOnce([{ ...enrollment, student }])
      .mockResolvedValueOnce([{ class: 6, section: 'A', roll: 1, fourth_subject: null }]);
    const out = await service.getStudentsPaginated(7, { year: 2026 });
    expect(out.data[0]).toMatchObject({ id: 5, enrollment_id: 50, login_id: '260101', roll: 1 });
    expect(out.data[0]).not.toHaveProperty('password');
    expect(out.meta).toMatchObject({ availableClasses: [6], availableSections: ['A'] });
  });

  it('no rows → zero pages', async () => {
    enrollments.count.mockResolvedValue(0);
    expect((await service.getStudentsPaginated(7, { year: 2026 })).meta.totalPages).toBe(0);
  });
});

describe('StudentService reads', () => {
  it('getStudents / getClassStudents filter by school, year (and class)', async () => {
    students.findMany.mockResolvedValue([{ ...student, enrollments: [enrollment] }]);
    const rows = await service.getStudents(7, 2026);
    expect(students.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { school_id: 7, enrollments: { some: { year: 2026 } } } }),
    );
    expect(rows[0]).toMatchObject({ id: 5, enrollment_id: 50 });
    await service.getClassStudents(7, 2026, 6);
    expect(students.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { school_id: 7, enrollments: { some: { year: 2026, class: 6 } } },
      }),
    );
  });

  it('getClassStudents: 400 for a silly year, 404 when the class is empty', async () => {
    await expect(service.getClassStudents(7, 1999, 6)).rejects.toMatchObject({ status: 400 });
    students.findMany.mockResolvedValue([]);
    await expect(service.getClassStudents(7, 2026, 6)).rejects.toMatchObject({ status: 404 });
  });

  it('getStudentProfile picks the asked year, else the newest; 404 without enrollments', async () => {
    const older = { ...enrollment, id: 40, year: 2025 };
    students.findFirstOrThrow.mockResolvedValue({ ...student, enrollments: [enrollment, older] });
    expect(await service.getStudentProfile(7, 5, 2025)).toMatchObject({ enrollment_id: 40 });
    expect(await service.getStudentProfile(7, 5, 1990)).toMatchObject({ enrollment_id: 50 });
    expect(students.findFirstOrThrow.mock.calls[0][0].where).toEqual({ id: 5, school_id: 7 });
    students.findFirstOrThrow.mockResolvedValue({ ...student, enrollments: [] });
    await expect(service.getStudentProfile(7, 5)).rejects.toMatchObject({ status: 404 });
  });

  it('getStudentAttendance: month window, stats, school scope', async () => {
    attendence.findMany.mockResolvedValue([
      { id: 1, date: '2026-02-01', status: 'present ' },
      { id: 2, date: '2026-02-02', status: 'absent' },
      { id: 3, date: '2026-02-03', status: 'present' },
    ]);
    const out = await service.getStudentAttendance(7, 5, { year: 2026, month: 1 });
    expect(attendence.findMany.mock.calls[0][0].where).toEqual({
      school_id: 7,
      student_id: 5,
      date: { gte: '2026-02-01', lte: '2026-02-28' },
    });
    expect(out.stats).toEqual({
      present: 2,
      absent: 1,
      runAwayed: 0,
      total: 3,
      attendanceRate: 67,
    });
    await service.getStudentAttendance(7, 5, { year: 2026 });
    expect(attendence.findMany.mock.calls[1][0].where.date).toEqual({ startsWith: '2026-' });
  });

  it('getAlumni is school scoped and never selects the password', async () => {
    students.findMany.mockResolvedValue([student]);
    const out = await service.getAlumni(7);
    expect(students.findMany.mock.calls[0][0]).toMatchObject({
      where: { school_id: 7 },
      omit: { password: true },
    });
    expect(out[0]).not.toHaveProperty('password');
  });
});

describe('StudentService writes', () => {
  it('update / remove put school_id in the where (wrong tenant → P2025 → 404)', async () => {
    students.update.mockResolvedValue(student);
    const out = await service.update(7, 5, { available: false });
    expect(students.update).toHaveBeenCalledWith({
      where: { id: 5, school_id: 7 },
      data: { available: false },
    });
    expect(out).not.toHaveProperty('password');
    await service.remove(7, 5);
    expect(students.delete).toHaveBeenCalledWith({ where: { id: 5, school_id: 7 } });
  });

  it('Prisma errors bubble up', async () => {
    students.delete.mockRejectedValue(Object.assign(new Error('x'), { code: 'P2025' }));
    await expect(service.remove(7, 5)).rejects.toMatchObject({ code: 'P2025' });
  });

  it('removeMany counts deleted rows, 404 when none match', async () => {
    students.deleteMany.mockResolvedValue({ count: 2 });
    expect(await service.removeMany(7, [1, 2, 3])).toBe(2);
    expect(students.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [1, 2, 3] }, school_id: 7 },
    });
    students.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.removeMany(7, [9])).rejects.toMatchObject({ status: 404 });
  });
});
