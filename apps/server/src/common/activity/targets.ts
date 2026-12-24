import { classLabel } from '@school/shared-schemas';
import type { ActivityContext } from './activity.decorator.js';

/** Joins the parts that exist: "Class Six A · Mathematics". */
export const line = (...parts: unknown[]) =>
  parts
    .filter((p) => p !== null && p !== undefined && p !== '')
    .map(String)
    .join(' · ');

/** "Class Nine A", "KG", or "" when the class is missing. */
export const classText = (cls: unknown, section?: unknown) => {
  const n = Number(cls);
  if (cls === null || cls === undefined || cls === '' || !Number.isInteger(n)) return '';
  return `${classLabel(n)}${section ? ` ${section}` : ''}`;
};

export const count = (n: unknown, one: string, many = `${one}s`) => {
  const v = Number(n) || 0;
  return `${v.toLocaleString('en')} ${v === 1 ? one : many}`;
};

/** ৳1,200 */
export const money = (v: unknown) =>
  `৳${Number(v ?? 0).toLocaleString('en', { maximumFractionDigits: 2 })}`;

/** Names of a few things, else how many: "Rahim, Karim" / "12 teachers". */
export const names = (rows: unknown, one: string, key = 'name', many = `${one}s`) => {
  const list = Array.isArray(rows) ? rows : [];
  return list.length > 0 && list.length <= 3
    ? list.map((r) => r?.[key]).join(', ')
    : count(list.length, one, many);
};

/** Platform routes: the school is the `:id` of the path. */
export const inPath = ({ params }: ActivityContext) => intId(params.id);

export const sumOf = (rows: unknown, key: string) =>
  (Array.isArray(rows) ? rows : []).reduce((sum, r) => sum + (Number(r?.[key]) || 0), 0);

export const intId = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : null;
};
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Reads one row of the school by the id in the path and turns it into a line. `school_id` is always
 * in the `where`, so another school's id finds nothing (and the handler answers 404 anyway).
 */
const byId =
  (model: string, select: object, text: (row: any) => string, param = 'id') =>
  async ({ db, schoolId, params }: ActivityContext) => {
    const raw = params[param];
    const id = UUID.test(raw ?? '') ? raw : intId(raw);
    if (id === null) return null;
    const row = await (db as any)[model].findFirst({
      where: { id, ...(schoolId ? { school_id: schoolId } : {}) },
      select,
    });
    return row ? text(row) : null;
  };

export const STUDENT = {
  name: true,
  enrollments: {
    orderBy: { year: 'desc' },
    take: 1,
    select: { class: true, section: true, roll: true },
  },
} as const;
export const studentText = (s: any) => {
  const e = s?.enrollments?.[0];
  return s ? line(s.name, e && classText(e.class, e.section), e && `Roll ${e.roll}`) : '';
};

/** A student named in the body or the result, for actions that only carry the id. */
export const studentById = async ({ db, schoolId }: ActivityContext, id: unknown) => {
  const n = intId(id);
  if (!n || !schoolId) return '';
  return studentText(
    await db.students.findFirst({ where: { id: n, school_id: schoolId }, select: STUDENT as any }),
  );
};

/** The classes these students are in that year: "Class Eight A", "Class Six A, Class Six B". */
export const classesOf = async (
  { db, schoolId }: ActivityContext,
  studentIds: number[],
  year: number,
) => {
  if (!schoolId || !studentIds.length) return '';
  const rows = await db.student_enrollments.findMany({
    where: { school_id: schoolId, year, student_id: { in: studentIds } },
    select: { class: true, section: true },
    distinct: ['class', 'section'],
    orderBy: [{ class: 'asc' }, { section: 'asc' }],
  });
  return rows.length > 3
    ? count(rows.length, 'class', 'classes')
    : rows.map((r) => classText(r.class, r.section)).join(', ');
};

/** "Class Eight A · 41 students", with the day when it isn't today's attendance. */
export const attendanceText = async (c: ActivityContext) => {
  const records: { studentId: number; date: string }[] = c.body.records ?? [];
  const ids = [...new Set(records.map((r) => Number(r.studentId)))];
  const dhaka = (at: Date) => at.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  const day = dhaka(new Date(records[0]!.date));
  return line(
    await classesOf(c, ids, Number(day.slice(0, 4))),
    count(ids.length, 'student'),
    day === dhaka(new Date()) ? '' : day,
  );
};

/** "Class Nine A · Annual Exam · 42 students" */
export const marksText = async (c: ActivityContext) => {
  const ids: number[] = (c.body.students ?? []).map((s: any) => Number(s.studentId));
  return line(
    await classesOf(c, ids, Number(c.body.year)),
    c.body.examName,
    count(ids.length, 'student'),
  );
};

const named = (model: string, param?: string) => byId(model, { name: true }, (r) => r.name, param);
const titled = (model: string) => byId(model, { title: true }, (r) => r.title ?? '');

/** What the row in the path is called, per kind of thing. */
export const of = {
  student: byId('students', STUDENT, studentText),
  studentOfMarks: byId('students', STUDENT, studentText, 'studentId'),
  enrollment: byId(
    'student_enrollments',
    { class: true, section: true, roll: true, student: { select: { name: true } } },
    (r) => line(r.student.name, classText(r.class, r.section), `Roll ${r.roll}`),
  ),
  result: byId(
    'student_enrollments',
    { class: true, section: true, roll: true, year: true, student: { select: { name: true } } },
    (r) => line(r.student.name, classText(r.class, r.section), `Roll ${r.roll}`, r.year),
    'enrollmentId',
  ),
  teacher: named('teachers'),
  staff: named('staffs'),
  exam: byId('exams', { exam_name: true, exam_year: true }, (r) => line(r.exam_name, r.exam_year)),
  examFile: async (c: ActivityContext) =>
    line(
      await byId(
        'exams',
        { exam_name: true, exam_year: true },
        (r) => line(r.exam_name, r.exam_year),
        'examId',
      )(c),
      classText(c.params.class),
    ),
  subject: byId('subjects', { name: true, class: true, year: true }, (r) =>
    line(r.name, classText(r.class), r.year),
  ),
  level: byId(
    'levels',
    { class_name: true, section: true, year: true, teacher: { select: { name: true } } },
    (r) => line(classText(r.class_name, r.section), r.teacher.name, r.year),
  ),
  notice: titled('notices'),
  event: titled('events'),
  holiday: titled('holidays'),
  syllabus: byId('syllabus', { class: true, year: true }, (r) => line(classText(r.class), r.year)),
  category: byId('categories', { category: true }, (r) => r.category),
  image: byId(
    'gallery',
    { caption: true, event: { select: { title: true } }, category: { select: { category: true } } },
    (r) => line(r.caption, r.event?.title ?? r.category?.category),
  ),
  feeHead: named('fee_heads'),
  feeWaiver: byId(
    'fee_waivers',
    { student: { select: STUDENT }, fee_head: { select: { name: true } } },
    (r) => line(studentText(r.student), r.fee_head?.name),
  ),
  feeReceipt: byId(
    'fee_receipts',
    {
      receipt_no: true,
      total: true,
      class: true,
      section: true,
      student: { select: { name: true } },
    },
    (r) =>
      line(
        `Receipt ${r.receipt_no}`,
        r.student.name,
        classText(r.class, r.section),
        money(r.total),
      ),
  ),
  accHead: named('acc_heads'),
  costCenter: named('acc_cost_centers'),
  voucher: byId(
    'acc_vouchers',
    { id: true, narration: true, lines: { select: { debit: true } } },
    (r) =>
      line(
        `No. ${r.id}`,
        money(r.lines.reduce((sum: number, l: any) => sum + Number(l.debit), 0)),
        r.narration,
      ),
  ),
  admissionResult: byId('admission_result', { class_name: true, admission_year: true }, (r) =>
    line(r.class_name, r.admission_year),
  ),
  certificate: byId(
    'certificates',
    { student_name_en: true, exam: true, passing_year: true },
    (r) => line(r.student_name_en, r.exam, r.passing_year),
  ),
  certificateApplication: byId(
    'certificate_applications',
    { student_name_bn: true, exam: true, passing_year: true },
    (r) => line(r.student_name_bn, r.exam, r.passing_year),
  ),
  smsSend: titled('sms_sends'),
  schoolCode: byId('school_access_codes', { role_hint: true }, (r) =>
    r.role_hint ? `For ${r.role_hint}s` : 'For everyone',
  ),
  /** Platform routes, no school in the context. */
  examType: named('exam_types'),
};

/** Public forms: the student's name and class, nothing else from the form. */
export const applicant = async ({ db, schoolId, params }: ActivityContext) => {
  if (!schoolId || !UUID.test(params.id ?? '')) return null;
  const row = await db.admission_form.findFirst({
    where: { id: params.id, school_id: schoolId },
    select: { student_name_en: true, admission_class: true },
  });
  return row && line(row.student_name_en, row.admission_class);
};

const PROGRAMS: Record<string, { model: string; label: string }> = {
  'class-6': { model: 'student_registration_class6', label: 'Class Six' },
  'class-8': { model: 'student_registration_class8', label: 'Class Eight' },
  'class-9': { model: 'student_registration_ssc', label: 'Class Nine' },
  'junior-scholarship': {
    model: 'student_registration_junior_scholarship',
    label: 'Junior Scholarship',
  },
};
export const programText = (c: ActivityContext) => PROGRAMS[c.params.program]?.label ?? '';

export const registrant = async ({ db, schoolId, params }: ActivityContext) => {
  const program = PROGRAMS[params.program];
  if (!schoolId || !program || !UUID.test(params.id ?? '')) return null;
  const row = await (db as any)[program.model].findFirst({
    where: { id: params.id, school_id: schoolId },
    select: { student_name_en: true },
  });
  return row && line(row.student_name_en, program.label);
};
