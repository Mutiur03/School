/**
 * What the marks entry screens show (mockup "School app marks entry, phone to laptop"), kept pure
 * so it can be tested: the exam and class pickers, the subject bar with its progress, the list
 * rows with their status line, the filter chips, and the sheets after a save.
 *
 * The rules for a single mark (limits, empty = not entered, totals) stay in ./entry.ts.
 */
import type { ClassMarksRow, Exam, RosterStudent, SaveMarksResult, Subject } from '@/lib/api';
import {
  cellText,
  changedStudents,
  isBreakdown,
  markColumns,
  subjectConfigured,
  type Draft,
  type MarkColumn,
  type Saved,
  type Conflict,
} from './entry';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2026-07-10` → `Jul 10` (no time zone involved). */
export function shortDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!m) return '';
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${month} ${Number(m[3])}` : '';
}

/** "Class Nine A" → "Nine A"; "KG" stays. */
export const shortClass = (label: string) => label.replace(/^Class /, '');

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/* ------------------------------------------------------------------ exams */

/** Exams of a year in start-date order (one per name). */
export function yearExams(exams: readonly Exam[], year: number): Exam[] {
  const seen = new Set<string>();
  return exams
    .filter((e) => e.exam_year === year)
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id)
    .filter((e) => (seen.has(e.exam_name) ? false : (seen.add(e.exam_name), true)));
}

/** Results are out when the exam is published (it shows on the website and marksheets). */
export const resultsOut = (e: Exam | null | undefined) => Boolean(e?.visible);

export interface ExamRowView {
  name: string;
  /** "Jun 10 to Jun 24 · Results out Jul 10" */
  line: string;
  badge: { text: string; tone: 'green' | 'blue' | 'grey' } | null;
  /** The exam doesn't cover the class that is open. */
  off: boolean;
}

/** One row of the exam picker. `cls` is the open class (null before one is picked). */
export function examRow(
  e: Exam,
  cls: number | null,
  classLabel: (cls: number) => string,
): ExamRowView {
  const dates = `${shortDate(e.start_date)} to ${shortDate(e.end_date)}`;
  const off = cls !== null && !e.levels.includes(cls);
  const names = [...e.levels].sort((a, b) => a - b).map(classLabel);
  const res = off
    ? names.length === 0
      ? 'No classes yet'
      : names.length <= 2
        ? `${names.join(' and ')} only`
        : `${names.length} other classes`
    : resultsOut(e)
      ? `Results out ${shortDate(e.result_date)}`
      : `Results on ${shortDate(e.result_date)}`;
  const badge: ExamRowView['badge'] = off
    ? { text: `Not for ${shortClass(classLabel(cls!))}`, tone: 'grey' }
    : resultsOut(e)
      ? { text: 'Results out', tone: 'green' }
      : e.is_year_end
        ? { text: 'Year end', tone: 'blue' }
        : null;
  return { name: e.exam_name, line: `${dates} · ${res}`, badge, off };
}

/** The amber note above the list when the results are already out. */
export const publishedNote = (e: Exam) =>
  `${e.exam_name} results came out on ${shortDate(e.result_date)}. Students, parents and the website see any change as soon as you save.`;

/* --------------------------------------------------------------- subjects */

/** Parts a mark can be typed in: the single "Marks" box, or the CQ / MCQ / Prac with a limit. */
export function entryColumns(s: Subject): MarkColumn[] {
  return markColumns(s).filter((c) => c.max > 0);
}

/** "CQ 70 · MCQ 30 · Science only", "Out of 100", "No mark limits yet". */
export function subjectMeta(s: Subject): string {
  if (!subjectConfigured(s)) return 'No mark limits yet';
  const parts = isBreakdown(s)
    ? entryColumns(s)
        .map((c) => `${c.label} ${c.max}`)
        .join(' · ')
    : `Out of ${s.full_mark}`;
  return s.group ? `${parts} · ${s.group} only` : parts;
}

/** Students who take the subject: the group's students for a group subject (e.g. Physics). */
export const takers = <T extends RosterStudent>(s: Subject, students: readonly T[]) =>
  s.group ? students.filter((st) => (st.group ?? '') === s.group) : [...students];

export type ProgressTone = 'progress' | 'done' | 'limits';

export interface SubjectProgress {
  done: number;
  total: number;
  /** "24 of 42", or "Set limits". */
  text: string;
  /** 0…1 */
  ratio: number;
  tone: ProgressTone;
}

export function progressOf(s: Subject, done: number, total: number): SubjectProgress {
  if (!subjectConfigured(s))
    return { done: 0, total, text: 'Set limits', ratio: 1, tone: 'limits' };
  const d = Math.min(done, total);
  return {
    done: d,
    total,
    text: `${d} of ${total}`,
    ratio: total ? d / total : 0,
    tone: total > 0 && d === total ? 'done' : 'progress',
  };
}

/** Saved progress of every subject (students with a mark), from the class marks of the exam. */
export function savedProgress(
  subjects: readonly Subject[],
  students: readonly RosterStudent[],
  rows: readonly ClassMarksRow[],
): Map<number, SubjectProgress> {
  const ids = new Set(students.map((s) => s.student_id));
  const out = new Map<number, SubjectProgress>();
  for (const s of subjects) {
    const mine = takers(s, students);
    const mineIds = new Set(mine.map((st) => st.student_id));
    let done = 0;
    for (const r of rows) {
      if (!ids.has(r.student_id) || !mineIds.has(r.student_id)) continue;
      const m = r.marks.find((x) => x.subject_id === s.id);
      if (!m) continue;
      const entered = isBreakdown(s)
        ? m.cq_marks !== null || m.mcq_marks !== null || m.practical_marks !== null
        : m.marks !== null;
      if (entered) done++;
    }
    out.set(s.id, progressOf(s, done, mine.length));
  }
  return out;
}

/** "28 Science students take Physics. Some take it as their 4th subject." */
export function scopeNote(s: Subject, takersCount: number, fourthCount: number): string | null {
  if (!s.group) return null;
  const base = `${plural(takersCount, `${s.group} student`)} take ${s.name}.`;
  return fourthCount > 0 ? `${base} Some take it as their 4th subject.` : base;
}

/* ------------------------------------------------------------------- rows */

export type MarkFilter = 'all' | 'todo' | 'changed' | 'over';

export type RowTone = 'over' | 'changed' | 'empty' | 'saved';

export interface MarkRowView {
  studentId: number;
  roll: number;
  name: string;
  /** Text per entry column. */
  texts: string[];
  /** Column index → "CQ 78 is over 70". */
  over: Record<number, string>;
  /** Shown total, '—' when nothing is entered. */
  total: string;
  tone: RowTone;
  /** "CQ 78 is over 70" / "Changed, not saved" / "Not entered" / "Science · 4th subject" / "Saved" */
  line: string;
  /** "Science · 4th subject" (wide table: under the name). */
  tags: string;
  /** Wide table status column. */
  status: string;
}

/** "75", "CQ 45, MCQ 20" or "no mark": one side of a student's conflicts. */
export const conflictText = (cells: readonly Conflict[], side: 'theirs' | 'mine') =>
  cells.map((c) => `${c.field === 'marks' ? '' : `${c.label} `}${c[side] || 'no mark'}`).join(', ');

export function markRow(p: {
  subject: Subject;
  student: RosterStudent & { fourth_subject_id?: number | null };
  draft: Draft;
  saved: Saved;
  changed: ReadonlySet<number>;
  /** This student's cells someone else changed meanwhile. */
  conflicts?: readonly Conflict[];
}): MarkRowView {
  const { subject, student, draft, saved } = p;
  const id = student.student_id;
  const cols = entryColumns(subject);
  const texts = cols.map((c) => cellText(draft, saved, id, c.field));
  const over: Record<number, string> = {};
  cols.forEach((c, i) => {
    const t = texts[i]!.trim();
    if (t !== '' && /^\d+$/.test(t) && Number(t) > c.max)
      over[i] = `${c.label} ${t} is over ${c.max}`;
  });
  const empty = texts.every((t) => t.trim() === '');
  const tags = [
    subject.group ? (student.group ?? '') : '',
    student.fourth_subject_id === subject.id ? '4th subject' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const overMsg = Object.values(over)[0];
  const tone: RowTone = overMsg
    ? 'over'
    : p.changed.has(id)
      ? 'changed'
      : empty
        ? 'empty'
        : 'saved';
  const theirs = p.conflicts?.length ? conflictText(p.conflicts, 'theirs') : null;
  const line =
    tone === 'over'
      ? overMsg!
      : tone === 'changed'
        ? theirs
          ? `Someone else saved ${theirs}`
          : 'Changed, not saved'
        : tone === 'empty'
          ? 'Not entered'
          : tags || 'Saved';
  // Over-the-limit numbers still count here, so the total matches what is typed.
  const total = empty
    ? '—'
    : String(texts.reduce((sum, t) => sum + (/^\d+$/.test(t.trim()) ? Number(t.trim()) : 0), 0));
  const status =
    tone === 'over'
      ? overMsg!
      : tone === 'changed'
        ? theirs
          ? `Saved as ${theirs}`
          : 'Changed'
        : tone === 'empty'
          ? 'Not entered'
          : 'Saved';
  return {
    studentId: id,
    roll: student.roll,
    name: student.name,
    texts,
    over,
    total,
    tone,
    line,
    tags,
    status,
  };
}

export interface ListCounts {
  all: number;
  todo: number;
  changed: number;
  over: number;
  entered: number;
}

export function listCounts(rows: readonly MarkRowView[]): ListCounts {
  const c = { all: rows.length, todo: 0, changed: 0, over: 0, entered: 0 };
  for (const r of rows) {
    if (r.tone === 'empty') c.todo++;
    else c.entered++;
    if (r.tone === 'over') c.over++;
    if (r.tone === 'over' || r.tone === 'changed') c.changed++;
  }
  return c;
}

/** Rows a chip and the search box leave on the list. */
export function filterRows(rows: readonly MarkRowView[], filter: MarkFilter, search: string) {
  const q = search.trim().toLowerCase();
  return rows.filter((r) => {
    if (q && !r.name.toLowerCase().includes(q) && String(r.roll) !== q) return false;
    if (filter === 'todo') return r.tone === 'empty';
    if (filter === 'changed') return r.tone === 'changed' || r.tone === 'over';
    if (filter === 'over') return r.tone === 'over';
    return true;
  });
}

export interface ChipView {
  key: MarkFilter;
  label: string;
  count: number;
  danger?: boolean;
}

/** All / Not entered always; Changed and Over the limit only while there are any. */
export function chips(c: ListCounts, filter: MarkFilter): ChipView[] {
  const out: ChipView[] = [
    { key: 'all', label: 'All', count: c.all },
    { key: 'todo', label: 'Not entered', count: c.todo },
  ];
  if (c.changed || filter === 'changed')
    out.push({ key: 'changed', label: 'Changed', count: c.changed });
  if (c.over || filter === 'over')
    out.push({ key: 'over', label: 'Over the limit', count: c.over, danger: true });
  return out;
}

/** Line in the save bar. */
export function saveNote(c: ListCounts, busy: boolean): { text: string; danger: boolean } {
  if (busy) return { text: `Saving marks for ${plural(c.changed, 'student')}…`, danger: false };
  if (c.over)
    return {
      text: `${c.over} mark${c.over === 1 ? ' is' : 's are'} over the limit. Fix before saving.`,
      danger: true,
    };
  return { text: `${plural(c.changed, 'student')} changed, not saved yet`, danger: false };
}

/* ------------------------------------------------------------ after save */

export interface ListLine {
  roll: number | null;
  name: string;
  text: string;
}

/** Students the server skipped: "Student 12 not enrolled in 2026" → their row. */
export function skippedLines(
  errors: readonly string[],
  students: readonly RosterStudent[],
): { lines: ListLine[]; ids: number[] } {
  const lines: ListLine[] = [];
  const ids: number[] = [];
  for (const e of errors) {
    const m = /^Student (\d+) not enrolled in (\d+)/.exec(e);
    const st = m ? students.find((s) => s.student_id === Number(m[1])) : undefined;
    if (m && st) {
      ids.push(st.student_id);
      lines.push({ roll: st.roll, name: st.name, text: `Not enrolled for ${m[2]}` });
    } else if (/^Teacher \d+ not authorized/.test(e)) {
      lines.push({
        roll: null,
        name: 'Not your class',
        text: 'You can only save marks for your own class.',
      });
    } else {
      lines.push({ roll: null, name: 'Not saved', text: e });
    }
  }
  return { lines, ids };
}

export type SaveOutcome =
  | { kind: 'saved'; toast: string }
  | { kind: 'conflict'; keep: number[] }
  | { kind: 'partial'; title: string; text: string; lines: ListLine[]; keep: number[] };

export function saveOutcome(
  result: SaveMarksResult,
  subject: Subject,
  sent: number,
  students: readonly RosterStudent[],
): SaveOutcome {
  if (!result.errors.length && result.conflicts.length) {
    return { kind: 'conflict', keep: result.conflicts };
  }
  if (!result.errors.length) {
    return { kind: 'saved', toast: `Saved ${subject.name} marks for ${plural(sent, 'student')}.` };
  }
  const { lines, ids } = skippedLines(result.errors, students);
  for (const id of result.conflicts) {
    const st = students.find((s) => s.student_id === id);
    lines.push({
      roll: st?.roll ?? null,
      name: st?.name ?? 'Student',
      text: 'Changed by someone else',
    });
    ids.push(id);
  }
  const skipped = Math.max(ids.length, lines.length);
  const ok = Math.max(0, sent - skipped);
  return {
    kind: 'partial',
    title: `Saved ${plural(ok, 'student')}, ${skipped} skipped`,
    text:
      skipped === 1
        ? 'This one wasn’t saved. Its marks are still on the list.'
        : 'These weren’t saved. Their marks are still on the list.',
    lines,
    keep: ids,
  };
}

/** Rows of the "over the limit" sheet. */
export const overLines = (rows: readonly MarkRowView[]): ListLine[] =>
  rows
    .filter((r) => r.tone === 'over')
    .map((r) => ({ roll: r.roll, name: r.name, text: Object.values(r.over).join(', ') }));

/** Keep only these students' typed marks (the rest were saved). */
export function keepDraft(draft: Draft, ids: readonly number[]): Draft {
  const out: Draft = {};
  for (const id of ids) if (draft[id]) out[id] = draft[id]!;
  return out;
}

/** Changed students of a subject (re-exported for the screens). */
export const changedIds = (
  subject: Subject,
  students: readonly RosterStudent[],
  draft: Draft,
  saved: Saved,
) => new Set(changedStudents(subject, students, draft, saved));

/* ---------------------------------------------------------- student sheet */

export interface StudentSubjectLine {
  subjectId: number;
  name: string;
  /** "CQ 50 + MCQ 20", "Out of 100", "Not entered", "No mark limits yet" (+ " · 4th subject"). */
  note: string;
  /** "70/100" or "—". */
  total: string;
  current: boolean;
}

const sumOf = (xs: readonly (number | null)[]) =>
  xs.some((x) => x !== null) ? xs.reduce<number>((a, x) => a + (x ?? 0), 0) : null;

/**
 * The student sheet: every subject the student takes with what is entered. The open subject
 * shows what is typed now (`currentTexts`), the rest what is saved.
 */
export function studentLines(p: {
  student: RosterStudent;
  subjects: readonly Subject[];
  saved: ClassMarksRow | undefined;
  currentId: number | null;
  currentTexts: readonly string[] | null;
}): { lines: StudentSubjectLine[]; entered: number } {
  const { student } = p;
  let entered = 0;
  const lines = p.subjects
    .filter((s) => !s.group || s.group === student.group)
    .map((s): StudentSubjectLine => {
      const current = s.id === p.currentId;
      const cols = entryColumns(s);
      let values: (number | null)[];
      if (current && p.currentTexts) {
        values = p.currentTexts.map((t) => (/^\d+$/.test(t.trim()) ? Number(t.trim()) : null));
      } else {
        const m = p.saved?.marks.find((x) => x.subject_id === s.id);
        values = cols.map((c) => (m ? m[c.field] : null));
      }
      const total = sumOf(values);
      if (total !== null) entered++;
      const base = !subjectConfigured(s)
        ? 'No mark limits yet'
        : total === null
          ? 'Not entered'
          : isBreakdown(s)
            ? cols
                .map((c, i) => (values[i] === null ? null : `${c.label} ${values[i]}`))
                .filter(Boolean)
                .join(' + ')
            : `Out of ${s.full_mark}`;
      const note = student.fourth_subject_id === s.id ? `${base} · 4th subject` : base;
      return {
        subjectId: s.id,
        name: s.name,
        note,
        total: total === null ? '—' : `${total}/${s.full_mark}`,
        current,
      };
    });
  return { lines, entered };
}

/** "Roll 12 · Nine A · Science · 4th subject Higher Mathematics" */
export function studentMeta(
  student: RosterStudent,
  classShort: string,
  subjects: readonly Subject[],
): string {
  const fourth = subjects.find((s) => s.id === student.fourth_subject_id);
  return [
    `Roll ${student.roll}`,
    classShort,
    student.group ?? '',
    fourth ? `4th subject ${fourth.name}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
