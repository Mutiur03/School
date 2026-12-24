import {
  ACTIVITY_CHANGES_MAX,
  type ActivityChange,
  type ActivityChanges,
} from '@school/shared-schemas';
import type { ActivityContext, ActivityValue } from './activity.decorator.js';
import { classText, inPath, intId, money } from './targets.js';

/** Keeps an entry small: the first rows, and how many were left out. */
export const limited = ({ changed = [], first = [], counts }: ActivityChanges): ActivityChanges => {
  const kept = changed.slice(0, ACTIVITY_CHANGES_MAX);
  const keptFirst = first.slice(0, ACTIVITY_CHANGES_MAX - kept.length);
  const more = changed.length + first.length - kept.length - keptFirst.length;
  return {
    ...(kept.length ? { changed: kept } : {}),
    ...(keptFirst.length ? { first: keptFirst } : {}),
    ...(counts ? { counts } : {}),
    ...(more ? { more } : {}),
  };
};

/** What differs between two reads of the same thing. Undefined when nothing does. */
export const difference = (
  before: ActivityValue[],
  after: ActivityValue[],
): ActivityChanges | undefined => {
  const key = (v: ActivityValue) => `${v.id ?? ''}|${v.label}`;
  const old = new Map(before.map((v) => [key(v), v]));
  const now = new Map(after.map((v) => [key(v), v]));
  const rows: ActivityChange[] = [];
  for (const k of new Set([...old.keys(), ...now.keys()])) {
    const [was, is] = [old.get(k), now.get(k)];
    if ((was?.value ?? null) === (is?.value ?? null)) continue;
    const { who, roll, label } = (is ?? was)!;
    rows.push({
      ...(who ? { who, roll } : {}),
      label,
      before: was?.value ?? null,
      after: is?.value ?? null,
    });
  }
  if (!rows.length) return undefined;
  return limited(before.length ? { changed: rows } : { first: rows });
};

const day = (d: Date) => d.toISOString().slice(0, 10);
/** The row in the path, or the one a create returned. */
const rowId = ({ params, result }: ActivityContext) => intId(params.id ?? result?.id);

/** Reads behind `values`. Every one is limited to one school: the request's, or the path's on platform routes. */
export const values = {
  holiday: async (c: ActivityContext): Promise<ActivityValue[]> => {
    const id = rowId(c);
    if (!id || !c.schoolId) return [];
    const h = await c.db.holidays.findFirst({ where: { id, school_id: c.schoolId } });
    if (!h) return [];
    const oneDay = !h.end_date || h.end_date === h.start_date;
    return [
      { label: 'Name', value: h.title || null },
      { label: 'Date', value: oneDay ? h.start_date : `${h.start_date} to ${h.end_date}` },
      { label: 'Moon date', value: h.is_optional ? 'Yes' : 'No' },
      { label: 'Note', value: h.description || null },
    ];
  },

  /** Platform route: the types the school in the path may use. */
  schoolExamTypes: async (c: ActivityContext): Promise<ActivityValue[]> => {
    const schoolId = inPath(c);
    if (!schoolId) return [];
    const rows = await c.db.school_exam_types.findMany({
      where: { school_id: schoolId },
      include: { exam_type: { select: { name: true } } },
      orderBy: { exam_type: { sort_order: 'asc' } },
    });
    return rows.map((r) => ({ id: r.exam_type_id, label: r.exam_type.name, value: 'Allowed' }));
  },

  feeWaiver: async (c: ActivityContext): Promise<ActivityValue[]> => {
    const id = rowId(c);
    if (!id || !c.schoolId) return [];
    const w = await c.db.fee_waivers.findFirst({
      where: { id, school_id: c.schoolId },
      include: { fee_head: { select: { name: true } } },
    });
    if (!w) return [];
    return [
      { label: 'Fee', value: w.fee_head?.name ?? 'Every waivable fee' },
      { label: 'Waiver', value: w.percent ? `${Number(w.value)}%` : money(w.value) },
      { label: 'Year', value: String(w.year) },
      { label: 'Note', value: w.note || null },
    ];
  },

  feeReceipt: async (c: ActivityContext): Promise<ActivityValue[]> => {
    const id = rowId(c);
    if (!id || !c.schoolId) return [];
    const r = await c.db.fee_receipts.findFirst({
      where: { id, school_id: c.schoolId },
      include: { items: { include: { fee_head: { select: { name: true } } } } },
    });
    if (!r) return [];
    const perHead = new Map<string, number>();
    for (const i of r.items) {
      perHead.set(i.fee_head.name, (perHead.get(i.fee_head.name) ?? 0) + Number(i.amount));
    }
    return [
      { label: 'Date', value: day(r.date) },
      ...[...perHead].map(([label, sum]) => ({ id: 'fee', label, value: money(sum) })),
      { label: 'Total', value: money(r.total) },
    ];
  },

  /** Body names the class and the year; it is not validated yet when this first runs. */
  feeStructure: async ({ db, schoolId, body }: ActivityContext): Promise<ActivityValue[]> => {
    const [year, cls] = [Number(body.year), Number(body.class)];
    if (!schoolId || !intId(year) || !Number.isInteger(cls) || Math.abs(cls) > 100) return [];
    const rows = await db.fee_structures.findMany({
      where: { school_id: schoolId, year, class: cls },
      include: { fee_head: { select: { name: true } } },
      orderBy: { fee_head_id: 'asc' },
    });
    return rows.map((r) => ({ label: r.fee_head.name, value: money(r.amount) }));
  },

  voucher: async (c: ActivityContext): Promise<ActivityValue[]> => {
    const id = rowId(c);
    if (!id || !c.schoolId) return [];
    const v = await c.db.acc_vouchers.findFirst({
      where: { id, school_id: c.schoolId },
      include: { lines: { include: { head: { select: { name: true } } }, orderBy: { id: 'asc' } } },
    });
    if (!v) return [];
    const sums = new Map<string, number>();
    for (const l of v.lines) {
      for (const side of ['debit', 'credit'] as const) {
        const label = `${l.head.name}, ${side}`;
        if (Number(l[side])) sums.set(label, (sums.get(label) ?? 0) + Number(l[side]));
      }
    }
    return [
      { label: 'Date', value: day(v.date) },
      { label: 'Type', value: v.type },
      { label: 'Narration', value: v.narration || null },
      { label: 'Reference', value: v.reference || null },
      ...[...sums].map(([label, sum]) => ({ id: 'line', label, value: money(sum) })),
    ];
  },

  /** The saved result of one student (path) or several (body). */
  results: async ({ db, schoolId, params, body }: ActivityContext): Promise<ActivityValue[]> => {
    const sent: unknown[] = params.enrollmentId
      ? [params.enrollmentId]
      : Array.isArray(body.enrollment_ids)
        ? body.enrollment_ids
        : [];
    const ids = sent.map(intId).filter((id) => id !== null);
    if (!schoolId || !ids.length) return [];
    const rows = await db.student_enrollments.findMany({
      where: { school_id: schoolId, id: { in: ids } },
      select: {
        id: true,
        class: true,
        section: true,
        roll: true,
        status: true,
        result_held: true,
        student: { select: { name: true } },
      },
      orderBy: [{ class: 'asc' }, { section: 'asc' }, { roll: 'asc' }],
    });
    return rows.map((r) => ({
      ...(params.enrollmentId
        ? { label: 'Result' }
        : {
            id: r.id,
            who: r.student.name,
            roll: r.roll ?? undefined,
            label: classText(r.class, r.section),
          }),
      value: r.result_held ? 'Withheld' : r.status,
    }));
  },
};

type Marks = {
  cq_marks: number | null;
  mcq_marks: number | null;
  practical_marks: number | null;
  marks: number | null;
};
const PARTS = [
  ['cq_marks', 'CQ'],
  ['mcq_marks', 'MCQ'],
  ['practical_marks', 'Practical'],
] as const;
const text = (v: number | null) => (v === null ? null : String(v));

/** One marks save. `subject` only when the save covers several. */
export const marksChanges = (
  rows: { who: string; roll: number; subject?: string; before?: Marks; after: Marks }[],
): ActivityChanges => {
  const changed: ActivityChange[] = [];
  const first: ActivityChange[] = [];
  const label = (subject: string | undefined, part: string) =>
    subject ? `${subject}, ${part}` : part;

  for (const { who, roll, subject, before, after } of [...rows].sort((a, b) => a.roll - b.roll)) {
    const parts = PARTS.filter(([key]) => after[key] !== null || (before?.[key] ?? null) !== null);
    if (before) {
      const fields = parts.length ? parts : ([['marks', 'Marks']] as const);
      for (const [key, part] of fields) {
        if (before[key] === after[key]) continue;
        changed.push({
          who,
          roll,
          label: label(subject, part),
          before: text(before[key]),
          after: text(after[key]),
        });
      }
    } else {
      const split = parts.map(([key, part]) => `${part} ${after[key]}`).join(', ');
      first.push({
        who,
        roll,
        label: label(subject, split || 'Marks'),
        before: null,
        after: text(after.marks),
      });
    }
  }
  return limited({ changed, first });
};

const ATTENDANCE: Record<string, string> = {
  present: 'Present',
  absent: 'Absent',
  'run-awayed': 'Ran away',
};

/** One attendance save: totals, what was changed, and who was not present the first time. */
export const attendanceChanges = (
  rows: { who: string; roll?: number; date?: string; before?: string; after: string }[],
): ActivityChanges => {
  const word = (status: string) => ATTENDANCE[status.trim()] ?? status;
  const changed: ActivityChange[] = [];
  const first: ActivityChange[] = [];
  for (const { who, roll, date, before, after } of rows) {
    const is = word(after);
    if (before === undefined) {
      if (after !== 'present')
        first.push({ who, roll, label: date ?? is, before: null, after: is });
    } else if (word(before) !== is) {
      changed.push({ who, roll, label: date ?? 'Attendance', before: word(before), after: is });
    }
  }
  const counts = Object.entries(ATTENDANCE).map(([status, label]) => ({
    label,
    value: rows.filter((r) => r.after === status).length,
  }));
  return limited({ changed, first, counts });
};
