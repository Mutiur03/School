import { prisma } from '../../../config/prisma.js';
import { redis } from '../../../config/redis.js';
import { asSuperAdmin } from '../../../test/http-test.js';
import { ClassSummaryService } from './class-summary.service.js';
import { MarksheetRenderer } from './marksheet-renderer.js';
import { examProgressByClass } from './exam-progress.query.js';

// The SQL progress count must equal what the results page says (classResults state !== 'missing').
// Real DB; data lives in YEAR 2094 (distinct per http spec) and is removed in afterAll.
const YEAR = 2094;
const EXAM = 'Progress Spec Exam';
const admin = { id: 1, role: 'admin' } as any;
let schoolId = 0;
let examId = 0;
let otherExamId = 0;
let service: ClassSummaryService;

let leftId = 0;
const created = {
  students: [] as number[],
  subjects: [] as number[],
  exams: [] as number[],
  types: [] as number[],
};

beforeAll(async () => {
  service = new ClassSummaryService(prisma as any, new MarksheetRenderer(prisma as any));
  await asSuperAdmin(async () => {
    const school = await prisma.school.findFirst({ orderBy: { id: 'asc' } });
    if (!school) throw new Error('need a seeded school');
    schoolId = school.id;
    // (exam_type, year, school) is unique: each exam gets its own throwaway type.
    const mkExam = async (name: string) => {
      const type = await prisma.exam_types.create({ data: { name: 'PS Spec ' + name } });
      created.types.push(type.id);
      const e = await prisma.exams.create({
        data: {
          school_id: schoolId,
          exam_name: name,
          exam_year: YEAR,
          exam_type_id: type.id,
          start_date: `${YEAR}-01-01`,
          end_date: `${YEAR}-01-10`,
          result_date: `${YEAR}-12-31`,
          levels: [6, 7, 8],
        },
      });
      created.exams.push(e.id);
      return e.id;
    };
    examId = await mkExam(EXAM);
    otherExamId = await mkExam('Progress Spec Other Exam');

    const sub = async (
      name: string,
      cls: number,
      extra: Record<string, unknown> = {},
    ): Promise<number> => {
      const s = await prisma.subjects.create({
        data: { school_id: schoolId, name, class: cls, year: YEAR, full_mark: 100, ...extra },
      });
      created.subjects.push(s.id);
      return s.id;
    };
    // Class 6: plain, grouped, a two-paper subject under a `main` parent, and a continuous one.
    const bangla = await sub('PS Bangla', 6);
    const math = await sub('PS Math', 6);
    const english = await sub('PS English', 6, { subject_type: 'main' });
    const eng1 = await sub('PS English 1', 6, { subject_type: 'paper', parent_id: english });
    const eng2 = await sub('PS English 2', 6, { subject_type: 'paper', parent_id: english });
    const physics = await sub('PS Physics', 6, { group: 'Science' });
    const history = await sub('PS History', 6, { group: 'Arts' });
    const ca = await sub('PS Activity', 6, { assessment_type: 'continuous' });
    const base6 = [bangla, math, eng1, eng2, ca];
    // Class 7: one subject.
    const bangla7 = await sub('PS Bangla 7', 7);

    let n = 0;
    const student = async (
      cls: number,
      group: string | null,
      marks: [number, number | null][],
      exam = examId,
      available = true,
    ) => {
      n += 1;
      const s = await prisma.students.create({
        data: {
          school_id: schoolId,
          login_id: BigInt(YEAR * 1000 + n),
          name: `PS Student ${n}`,
          batch: String(YEAR),
          available,
        },
      });
      created.students.push(s.id);
      if (!available) leftId = s.id;
      const e = await prisma.student_enrollments.create({
        data: {
          school_id: schoolId,
          student_id: s.id,
          class: cls,
          year: YEAR,
          roll: n,
          section: 'A',
          group,
        },
      });
      if (marks.length) {
        await prisma.marks.createMany({
          data: marks.map(([subject_id, v]) => ({
            school_id: schoolId,
            enrollment_id: e.id,
            exam_id: exam,
            subject_id,
            marks: v,
          })),
        });
      }
    };
    const all = (ids: number[], v: number | null = 50): [number, number | null][] =>
      ids.map((i) => [i, v]);

    // Class 6 (8 students; complete: A, C, E)
    await student(6, null, all([...base6, physics, history])); //                A complete (no group = every subject)
    await student(6, null, all([...base6, history])); //                         B Physics missing
    await student(6, 'Science', all([...base6, physics])); //                    C complete
    await student(6, 'Science', [...all([...base6, physics]), [history, null]]); // D leftover row without value
    await student(6, 'Science', [...all([...base6, physics]), [history, 70]]); //   E leftover row with value
    await student(6, 'Arts', [...all([bangla, math, eng1, ca, history]), [eng2, null]]); // F paper without value
    await student(6, 'Arts', []); //                                              G nothing
    await student(6, 'Science', [...all([...base6]), [physics, null]]); //       H subject row without value
    await student(6, null, all([...base6, physics, history]), examId, false); // left the school: not counted
    // Class 7 (4 students; complete: two)
    await student(7, null, []); //                                                 no marks
    await student(7, null, [[bangla7, 40]]); //                                    complete
    await student(7, null, [[bangla7, 40]], otherExamId); //                       marks only in another exam
    await student(7, null, [[bangla7, 0]]); //                                     0 is a value
  });
});

afterAll(async () => {
  await asSuperAdmin(async () => {
    await prisma.students.deleteMany({ where: { id: { in: created.students } } }); // cascades enrollments, marks
    await prisma.subjects.deleteMany({ where: { id: { in: created.subjects.reverse() } } });
    await prisma.exams.deleteMany({ where: { id: { in: created.exams } } });
    await prisma.exam_types.deleteMany({ where: { id: { in: created.types } } });
  });
  await prisma.$disconnect();
  redis.disconnect();
});

const LEVELS = [6, 7, 8];
const run = (ids: number[]) =>
  asSuperAdmin(() =>
    examProgressByClass(
      schoolId,
      ids.map((id) => ({ id, levels: LEVELS })),
    ),
  );

describe('examProgressByClass', () => {
  it('counts students and complete students per class', async () => {
    const got = await run([examId]);
    expect(got.get(examId)).toEqual([
      { class: 6, students: 8, complete: 3 },
      { class: 7, students: 4, complete: 2 },
      { class: 8, students: 0, complete: 0 },
    ]);
  });

  it('keeps exams apart when asked for together (marks of another exam do not count)', async () => {
    const got = await run([examId, otherExamId]);
    expect(got.get(examId)?.[0]).toEqual({ class: 6, students: 8, complete: 3 });
    // The other exam only has one class-7 mark row, and class 7 has a single subject.
    expect(got.get(otherExamId)).toEqual([
      { class: 6, students: 8, complete: 0 },
      { class: 7, students: 4, complete: 1 },
      { class: 8, students: 0, complete: 0 },
    ]);
  });

  it('agrees with the results page (classResults) for every class', async () => {
    const got = await run([examId]);
    await asSuperAdmin(async () => {
      for (const p of got.get(examId)!) {
        const r = await service.classResults(schoolId, p.class, YEAR, EXAM, admin);
        // The results page still lists students who left.
        const students = r.students.filter((s) => s.studentId !== leftId);
        expect(p).toEqual({
          class: p.class,
          students: students.length,
          complete: students.filter((s) => s.state !== 'missing').length,
        });
      }
    });
  });

  it('returns nothing for no exams', async () => {
    expect((await run([])).size).toBe(0);
  });
});
