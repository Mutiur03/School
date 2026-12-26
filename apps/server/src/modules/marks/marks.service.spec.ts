import { jest } from '@jest/globals';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;

// No DB, no Redis, no PDF engine: rlsTransaction runs on the fake client, marksheet cache calls are spies.
const executeRaw = jest.fn<Fn>().mockResolvedValue(0);
const txMarks = { findMany: (...args: any[]) => db.marks.findMany(...args) };
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma: {},
  rlsTransaction: (fn: (tx: unknown) => unknown) => fn({ $executeRaw: executeRaw, marks: txMarks }),
}));
jest.unstable_mockModule('@/utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const recomputeExamClassStats = jest.fn<Fn>().mockResolvedValue(false);
const loadSessionMarksheetPages = jest.fn<Fn>().mockResolvedValue({ version: 'v1', pages: [] });
const loadExamSheet = jest.fn<Fn>();
const invalidate = jest.fn<Fn>().mockResolvedValue(undefined);
const invalidateClasses = jest.fn<Fn>().mockResolvedValue(undefined);
const scheduleResultsRefresh = jest.fn<Fn>().mockResolvedValue(undefined);
// Stub the provider modules so the spec never loads R2/RabbitMQ/pdfkit; fakes are passed to the constructor.
jest.unstable_mockModule('../marksheets/cache/marksheet-cache.service.js', () => ({
  MarksheetCacheService: class {},
}));
jest.unstable_mockModule('../marksheets/pdf/marksheet-renderer.js', () => ({
  MarksheetRenderer: class {},
}));
const { MarksService } = await import('./marks.service.js');

const model = () => ({
  findFirst: jest.fn<Fn>().mockResolvedValue(null),
  findMany: jest.fn<Fn>().mockResolvedValue([]),
  update: jest.fn<Fn>().mockResolvedValue({}),
  updateMany: jest.fn<Fn>().mockResolvedValue({ count: 0 }),
  groupBy: jest.fn<Fn>().mockResolvedValue([]),
});
let db: Record<
  'exams' | 'student_enrollments' | 'subjects' | 'marks' | 'students',
  ReturnType<typeof model>
>;
let service: InstanceType<typeof MarksService>;

const S = 7; // school id
const YEAR = 2026;
const admin = { id: 1, role: 'admin' } as any;
const teacherOf = (section: string) =>
  ({ id: 2, role: 'teacher', levels: [{ class_name: 6, section, year: YEAR }] }) as any;
const enrollment = { id: 50, student_id: 100, class: 6, section: 'A', roll: 1 };

beforeEach(() => {
  jest.clearAllMocks();
  db = {
    exams: model(),
    student_enrollments: model(),
    subjects: model(),
    marks: model(),
    students: model(),
  };
  service = new MarksService(
    db as unknown as PrismaClient,
    { invalidate, invalidateClasses, scheduleResultsRefresh } as any,
    { recomputeExamClassStats, loadSessionMarksheetPages, loadExamSheet } as any,
  );
});

describe('saveMarks', () => {
  const dto = (subjectMarks: any[], studentId = 100) => ({
    examName: 'Annual',
    year: YEAR,
    students: [{ studentId, subjectMarks }],
  });
  const seed = (marking_scheme = 'TOTAL') => {
    db.exams.findFirst.mockResolvedValue({ id: 9, exam_name: 'Annual' });
    db.student_enrollments.findMany.mockResolvedValue([enrollment]);
    db.subjects.findMany.mockResolvedValue([{ id: 3, name: 'Math', marking_scheme }]);
  };
  // Call 0 is the per-exam lock, call 1 the bulk INSERT (Prisma.join flattens the row tuples).
  const insertedValues = () => (executeRaw.mock.calls[1][1] as any).values;
  const wrote = () => executeRaw.mock.calls.length > 1;
  const savedNow = (values: object) =>
    db.marks.findMany.mockResolvedValue([
      {
        enrollment_id: 50,
        subject_id: 3,
        cq_marks: null,
        mcq_marks: null,
        practical_marks: null,
        marks: null,
        ...values,
      },
    ]);

  it('404 when the exam is not in this school/year', async () => {
    await expect(service.saveMarks(S, dto([]), admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(db.exams.findFirst).toHaveBeenCalledWith({
      where: { school_id: S, exam_name: 'Annual', exam_year: YEAR },
    });
  });

  it('scopes lookups to the school and writes school_id in the upsert', async () => {
    seed();
    const res = await service.saveMarks(S, dto([{ subjectId: 3, marks: 80 }]), admin);

    expect(res).toEqual({ success: true, count: 1, errors: undefined });
    expect(db.student_enrollments.findMany).toHaveBeenCalledWith({
      where: { school_id: S, student_id: { in: [100] }, year: YEAR },
    });
    expect(db.subjects.findMany).toHaveBeenCalledWith({ where: { school_id: S, id: { in: [3] } } });
    expect(db.marks.findMany.mock.calls[0][0]).toMatchObject({
      where: { school_id: S, exam_id: 9 },
    });
    expect(insertedValues()).toEqual([S, 50, 3, 9, null, null, null, 80]);
    expect(recomputeExamClassStats).toHaveBeenCalledWith(expect.anything(), S, 9, 6, YEAR);
    expect(invalidate).toHaveBeenCalledWith(S, [100], 9);
    expect(invalidateClasses).not.toHaveBeenCalled();
  });

  it('BREAKDOWN subjects store cq + mcq + practical as the total', async () => {
    seed('BREAKDOWN');
    await service.saveMarks(
      S,
      dto([{ subjectId: 3, cq_marks: 40, mcq_marks: 25, practical_marks: null, marks: 999 }]),
      admin,
    );
    expect(insertedValues()).toEqual([S, 50, 3, 9, 40, 25, null, 65]);
  });

  it('BREAKDOWN with every part empty stores a null total', async () => {
    seed('BREAKDOWN');
    await service.saveMarks(S, dto([{ subjectId: 3, marks: 50 }]), admin);
    expect(insertedValues()).toEqual([S, 50, 3, 9, null, null, null, null]);
  });

  it('skips unchanged rows (no write, no invalidation)', async () => {
    seed();
    db.marks.findMany.mockResolvedValue([
      {
        enrollment_id: 50,
        subject_id: 3,
        cq_marks: null,
        mcq_marks: null,
        practical_marks: null,
        marks: 80,
      },
    ]);
    const res = await service.saveMarks(S, dto([{ subjectId: 3, marks: 80 }]), admin);
    expect(res.count).toBe(0);
    expect(wrote()).toBe(false);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('someone else changed the mark since: left alone and reported', async () => {
    seed();
    savedNow({ marks: 75 });
    const res = await service.saveMarks(
      S,
      dto([{ subjectId: 3, marks: 80, base: { marks: 60 } }]),
      admin,
    );
    expect(res).toMatchObject({ count: 0, conflicts: [{ studentId: 100, subjectId: 3 }] });
    expect(wrote()).toBe(false);
  });

  it('someone else entered a mark where there was none: also a conflict', async () => {
    seed();
    savedNow({ marks: 75 });
    const res = await service.saveMarks(
      S,
      dto([{ subjectId: 3, marks: 80, base: { marks: null } }]),
      admin,
    );
    expect(res.conflicts).toHaveLength(1);
  });

  it.each([
    ['nobody else changed it', 60, 1],
    ['someone else saved the same mark', 80, 0],
  ])('no conflict when %s', async (_, now, count) => {
    seed();
    savedNow({ marks: now });
    const res = await service.saveMarks(
      S,
      dto([{ subjectId: 3, marks: 80, base: { marks: 60 } }]),
      admin,
    );
    expect(res).toMatchObject({ count, conflicts: undefined });
  });

  it('without a base the typed mark wins (older app versions)', async () => {
    seed();
    savedNow({ marks: 75 });
    await service.saveMarks(S, dto([{ subjectId: 3, marks: 80 }]), admin);
    expect(insertedValues()).toEqual([S, 50, 3, 9, null, null, null, 80]);
  });

  it('BREAKDOWN: different parts changed by two people are both kept', async () => {
    seed('BREAKDOWN');
    savedNow({ cq_marks: 45, mcq_marks: 20, marks: 65 });
    const base = { cq_marks: 40, mcq_marks: 20, practical_marks: null, marks: 60 };
    await service.saveMarks(
      S,
      dto([{ subjectId: 3, cq_marks: 40, mcq_marks: 25, marks: 65, base }]),
      admin,
    );
    expect(insertedValues()).toEqual([S, 50, 3, 9, 45, 25, null, 70]);
  });

  it('invalidates whole classes when class-highest stats changed', async () => {
    seed();
    recomputeExamClassStats.mockResolvedValueOnce(true);
    await service.saveMarks(S, dto([{ subjectId: 3, marks: 80 }]), admin);
    expect(invalidateClasses).toHaveBeenCalledWith(S, 9, [6], YEAR);
    expect(scheduleResultsRefresh).toHaveBeenCalledWith(S, YEAR);
  });

  it('teacher outside the section: reported, nothing written', async () => {
    seed();
    const res = await service.saveMarks(S, dto([{ subjectId: 3, marks: 80 }]), teacherOf('B'));
    expect(res).toEqual({
      success: true,
      count: 0,
      errors: ['Teacher 2 not authorized for Class 6 Section A'],
    });
    expect(executeRaw).not.toHaveBeenCalled();
  });

  it('reports unknown students and subjects', async () => {
    seed();
    const res = await service.saveMarks(
      S,
      {
        examName: 'Annual',
        year: YEAR,
        students: [
          { studentId: 999, subjectMarks: [{ subjectId: 3, marks: 1 }] },
          { studentId: 100, subjectMarks: [{ subjectId: 4, marks: 1 }] },
        ],
      },
      admin,
    );
    expect(res.errors).toEqual(['Student 999 not enrolled in 2026', 'Subject 4 not found']);
  });
});

describe('getRoster / getClassMarks access', () => {
  it('admin: school + class + year (+ section)', async () => {
    await service.getRoster(S, 6, YEAR, 'A', admin);
    expect(db.student_enrollments.findMany.mock.calls[0][0]).toMatchObject({
      where: { school_id: S, class: 6, year: YEAR, section: 'A' },
    });
  });

  it('teacher without section: limited to assigned sections', async () => {
    await service.getRoster(S, 6, YEAR, undefined, teacherOf('B'));
    expect(db.student_enrollments.findMany.mock.calls[0][0]).toMatchObject({
      where: { school_id: S, section: { in: ['B'] } },
    });
  });

  it('teacher: foreign section → 403, unassigned class → 403', async () => {
    await expect(service.getRoster(S, 6, YEAR, 'A', teacherOf('B'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.getClassMarks(S, 7, YEAR, 'Annual', teacherOf('B')),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('class marks are scoped to the school and teacher sections', async () => {
    await service.getClassMarks(S, 6, YEAR, 'Annual', teacherOf('B'));
    expect(db.student_enrollments.findMany.mock.calls[0][0]).toMatchObject({
      where: { school_id: S, class: 6, year: YEAR, section: { in: ['B'] } },
    });
  });
});

describe('getStudentMarks', () => {
  const student = { id: 100, role: 'student' } as any;

  it('student: unpublished exam → 403', async () => {
    await expect(service.getStudentMarks(S, 100, YEAR, 'Annual', student)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(db.exams.findFirst).toHaveBeenCalledWith({
      where: { school_id: S, exam_name: 'Annual', exam_year: YEAR, visible: true },
      select: { id: true },
    });
  });

  it('student: someone else → 403', async () => {
    db.exams.findFirst.mockResolvedValue({ id: 9 });
    db.student_enrollments.findFirst.mockResolvedValue(enrollment);
    await expect(
      service.getStudentMarks(S, 100, YEAR, 'Annual', { id: 5, role: 'student' } as any),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('not enrolled → 404', async () => {
    await expect(service.getStudentMarks(S, 100, YEAR, 'Annual', admin)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('student sees only visible exams; papers show under their main subject', async () => {
    db.exams.findFirst.mockResolvedValue({ id: 9 });
    db.student_enrollments.findFirst.mockResolvedValue(enrollment);
    db.marks.findMany.mockResolvedValue([
      { marks: 30, subject: { name: 'Bangla 1st', parent: { name: 'Bangla' } } },
      { marks: 70, subject: { name: 'Math', parent: null } },
    ]);
    const res = await service.getStudentMarks(S, 100, YEAR, 'Annual', student);
    expect(res).toEqual([
      { subject: 'Bangla', marks: 30 },
      { subject: 'Math', marks: 70 },
    ]);
    expect(db.marks.findMany.mock.calls[0][0]).toMatchObject({
      where: {
        school_id: S,
        enrollment: { student_id: 100, year: YEAR },
        exam: { exam_name: 'Annual', visible: true },
      },
    });
  });
});

describe('getSessionPreview', () => {
  it("students: 403 until their class's year-end exam is published", async () => {
    db.student_enrollments.findFirst.mockResolvedValue(enrollment);
    const me = { id: 100, role: 'student' } as any;
    await expect(service.getSessionPreview(S, 100, YEAR, me)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(db.exams.findFirst).toHaveBeenCalledWith({
      where: {
        school_id: S,
        exam_year: YEAR,
        visible: true,
        is_year_end: true,
        levels: { has: 6 },
      },
      select: { id: true },
    });
    expect(loadSessionMarksheetPages).not.toHaveBeenCalled();
  });

  it('passes schoolId to the session loader; null when no page', async () => {
    db.student_enrollments.findFirst.mockResolvedValue(enrollment);
    await expect(service.getSessionPreview(S, 100, YEAR, admin)).resolves.toBeNull();
    expect(loadSessionMarksheetPages).toHaveBeenCalledWith(S, YEAR, {
      classLevel: 6,
      enrollmentIds: [50],
    });
  });
});

describe('getExamPreview', () => {
  it('students: 403 until the exam is published', async () => {
    const me = { id: 100, role: 'student' } as any;
    await expect(service.getExamPreview(S, 100, YEAR, 'Half', me)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(db.exams.findFirst).toHaveBeenCalledWith({
      where: { school_id: S, exam_year: YEAR, visible: true, exam_name: 'Half' },
      select: { id: true },
    });
    expect(loadExamSheet).not.toHaveBeenCalled();
  });

  it('year-end exam: only the flag (the session marksheet covers it)', async () => {
    loadExamSheet.mockResolvedValue({ isYearEnd: true, enrollment });
    await expect(service.getExamPreview(S, 100, YEAR, 'Annual', admin)).resolves.toEqual({
      is_year_end: true,
    });
    expect(loadExamSheet).toHaveBeenCalledWith(S, 100, YEAR, 'Annual', admin);
  });

  it('grades rows and sums totals like the PDF', async () => {
    const row = (subject: string, marks: number | null, extra = {}) => ({
      subject,
      assessment_type: 'exam',
      marking_scheme: 'TOTAL',
      full_mark: 100,
      pass_mark: 33,
      marks,
      highest_mark: 90,
      ...extra,
    });
    loadExamSheet.mockResolvedValue({
      isYearEnd: false,
      enrollment,
      studentDetails: {
        name: 'A',
        class: 6,
        section: 'A',
        roll: 1,
        group: null,
        classHighestTotal: 170,
        classHighestGrandTotal: 190,
        fourth_subject_id: null,
        applyBonus: false,
      },
      rows: [
        row('Bangla', 85),
        row('Math', 20),
        row('Art', 18, { assessment_type: 'continuous', full_mark: 20, pass_mark: 7 }),
      ],
    });
    const r = (await service.getExamPreview(S, 100, YEAR, 'Half Yearly', admin)) as any;
    expect(r.rows.map((x: any) => [x.subject, x.grade, x.gp])).toEqual([
      ['Bangla', 'A+', '5.00'],
      ['Math', 'F', '0.00'],
      ['Art', 'A+', '5.00'],
    ]);
    expect(r).toMatchObject({
      breakdown: false,
      total: 105,
      grand_total: 123,
      class_highest_total: 170,
      class_highest_grand_total: 190,
      is_failed: true,
      fail_count: 1,
    });
  });
});

describe('fourth subject', () => {
  it('single: update + invalidation scoped to the school', async () => {
    db.student_enrollments.findFirst.mockResolvedValue(enrollment);
    db.subjects.findFirst.mockResolvedValue({
      id: 12,
      class: 6,
      subject_type: 'single',
      group: null,
    });
    db.marks.findMany.mockResolvedValue([{ exam_id: 9 }]);
    await service.updateFourthSubject(S, 100, YEAR, 12, admin);
    expect(db.subjects.findFirst.mock.calls[0][0]).toMatchObject({
      where: { school_id: S, id: 12 },
    });
    expect(db.student_enrollments.update).toHaveBeenCalledWith({
      where: { id: 50, school_id: S },
      data: { fourth_subject_id: 12 },
    });
    expect(db.marks.findMany.mock.calls[0][0]).toMatchObject({ where: { school_id: S } });
    expect(invalidate).toHaveBeenCalledWith(S, [100], 9);
  });

  it('single: teacher of another section → 403', async () => {
    db.student_enrollments.findFirst.mockResolvedValue(enrollment);
    await expect(
      service.updateFourthSubject(S, 100, YEAR, null, teacherOf('B')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.student_enrollments.update).not.toHaveBeenCalled();
  });

  it.each([
    [null, NotFoundException], // other school's subject id: not found in this school
    [{ id: 12, class: 7, subject_type: 'single', group: null }, BadRequestException],
    [{ id: 12, class: 6, subject_type: 'single', group: 'Science' }, BadRequestException],
  ])('single: subject %j rejected', async (subject, error) => {
    db.student_enrollments.findFirst.mockResolvedValue({ ...enrollment, group: null });
    db.subjects.findFirst.mockResolvedValue(subject);
    await expect(service.updateFourthSubject(S, 100, YEAR, 12, admin)).rejects.toBeInstanceOf(
      error,
    );
    expect(db.student_enrollments.update).not.toHaveBeenCalled();
  });

  const bulk = { class: 9, year: YEAR, group: 'Science', subjectId: 12 };
  it.each([
    [null, NotFoundException],
    [{ id: 12, class: 10, subject_type: 'single', group: null }, BadRequestException],
    [{ id: 12, class: 9, subject_type: 'main', group: null }, BadRequestException],
    [{ id: 12, class: 9, subject_type: 'paper', group: 'Commerce' }, BadRequestException],
  ])('bulk: subject %j rejected', async (subject, error) => {
    db.subjects.findFirst.mockResolvedValue(subject);
    await expect(service.bulkUpdateFourthSubject(S, bulk)).rejects.toBeInstanceOf(error);
    expect(db.subjects.findFirst.mock.calls[0][0]).toMatchObject({
      where: { school_id: S, id: 12 },
    });
    expect(db.student_enrollments.updateMany).not.toHaveBeenCalled();
  });

  it('bulk: updates the class group in this school', async () => {
    db.subjects.findFirst.mockResolvedValue({
      id: 12,
      class: 9,
      subject_type: 'single',
      group: 'Science',
    });
    db.student_enrollments.findMany.mockResolvedValue([{ id: 50, student_id: 100 }]);
    db.student_enrollments.updateMany.mockResolvedValue({ count: 1 });
    const res = await service.bulkUpdateFourthSubject(S, bulk);
    expect(res).toEqual({ updatedCount: 1, studentIds: [100] });
    expect(db.student_enrollments.findMany.mock.calls[0][0]).toMatchObject({
      where: { school_id: S, class: 9, year: YEAR, group: 'Science' },
    });
    expect(db.student_enrollments.updateMany).toHaveBeenCalledWith({
      where: { school_id: S, id: { in: [50] } },
      data: { fourth_subject_id: 12 },
    });
  });

  it('counts: students per group and 4th subject in one class', async () => {
    db.student_enrollments.groupBy.mockResolvedValue([
      { group: 'Science', fourth_subject_id: 31, _count: { _all: 31 } },
      { group: 'Science', fourth_subject_id: null, _count: { _all: 17 } },
      { group: 'Commerce', fourth_subject_id: 40, _count: { _all: 12 } },
      { group: null, fourth_subject_id: null, _count: { _all: 2 } },
    ]);
    const res = await service.fourthSubjectCounts(S, 9, YEAR);
    expect(db.student_enrollments.groupBy.mock.calls[0][0]).toMatchObject({
      by: ['group', 'fourth_subject_id'],
      where: { school_id: S, class: 9, year: YEAR },
    });
    expect(res).toEqual({
      groups: [
        {
          group: 'Science',
          total: 48,
          subjects: [
            { subjectId: 31, count: 31 },
            { subjectId: null, count: 17 },
          ],
        },
        { group: 'Commerce', total: 12, subjects: [{ subjectId: 40, count: 12 }] },
      ],
    });
  });

  it('bulk: clearing skips the subject lookup; empty group → 0', async () => {
    const res = await service.bulkUpdateFourthSubject(S, { ...bulk, subjectId: null });
    expect(res).toEqual({ updatedCount: 0, studentIds: [] });
    expect(db.subjects.findFirst).not.toHaveBeenCalled();
  });
});
