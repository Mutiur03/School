/**
 * What the results screens show (mockup "School app results, phone to laptop"), kept pure so it
 * can be tested: the exam picker rows, the status card, the counts and filter chips, the student
 * rows, the student's marksheet (exam and whole year), the laptop's "at a glance" panel and the
 * publish dialog's list of missing marks.
 *
 * Grades, GPA, failed / missing subjects and places come from the server
 * (GET /api/marksheets/classes/:class/results); nothing here grades a mark.
 */
import type {
  ClassResultsLine,
  ClassResultsStudent,
  ClassResultsSubject,
  Exam,
  SessionMarksheet,
} from '@/lib/api';
import { sessionMarkHeads } from '@/lib/api';
import { GROUPS } from './filters';
import { plural, shortClass, shortDate } from '@/features/marks/view';

export const INK = '#0f172a';
export const MUTED = '#64748b';
export const FAINT = '#94a3b8';
export const RED = '#c10007';
export const AMBER = '#973c00';
export const GREEN = '#047857';

export interface Tint {
  bg: string;
  fg: string;
}

/** Letter grade colours (badges, the marks table). */
const LGC: Record<string, Tint> = {
  'A+': { bg: '#ecfdf5', fg: GREEN },
  A: { bg: '#ecfdf5', fg: GREEN },
  'A-': { bg: '#f0f9ff', fg: '#0369a1' },
  B: { bg: '#f0f9ff', fg: '#0369a1' },
  C: { bg: '#f8fafc', fg: '#475569' },
  D: { bg: '#fffbeb', fg: AMBER },
  F: { bg: '#fef2f2', fg: RED },
};
export const MISSING_TINT: Tint = { bg: '#fffbeb', fg: AMBER };
export const gradeTint = (g: string | null | undefined): Tint =>
  (g ? LGC[g] : undefined) ?? MISSING_TINT;

export const GRADES = ['A+', 'A', 'A-', 'B', 'C', 'D', 'F'] as const;

/** 1 → "1st", 12 → "12th", 22 → "22nd". */
export function ordinal(n: number): string {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  const u = n % 10;
  return `${n}${u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'}`;
}

const gpaText = (g: number | null) => (g === null ? '—' : g.toFixed(2));
/** "Bangla, English 2nd Paper" / "Bangla and Math" */
const names = (xs: readonly string[], last = ', ') =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')}${last}${xs[xs.length - 1]}`;

/* ------------------------------------------------------------------ exams */

export interface ResultExamRow {
  name: string;
  /** "Jun 10 to Jun 24 · year end" / "Class Ten only" */
  note: string;
  badge: { text: string; tone: 'green' | 'grey' };
  /** The exam doesn't cover the open class. */
  off: boolean;
}

export function resultExamRow(
  e: Exam,
  cls: number | null,
  classLabel: (cls: number) => string,
): ResultExamRow {
  const off = cls !== null && !e.levels.includes(cls);
  const levels = [...e.levels].sort((a, b) => a - b).map(classLabel);
  const note = off
    ? levels.length === 0
      ? 'No classes yet'
      : levels.length <= 2
        ? `${levels.join(' and ')} only`
        : `${levels.length} other classes`
    : `${shortDate(e.start_date)} to ${shortDate(e.end_date)}${e.is_year_end ? ' · year end' : ''}`;
  const badge: ResultExamRow['badge'] = off
    ? { text: `Not for ${shortClass(classLabel(cls!))}`, tone: 'grey' }
    : e.visible
      ? { text: 'Published', tone: 'green' }
      : { text: e.result_date ? `Due ${shortDate(e.result_date)}` : 'Not published', tone: 'grey' };
  return { name: e.exam_name, note, badge, off };
}

/* ----------------------------------------------------------------- counts */

export type ResultFilter = 'all' | 'passed' | 'failed' | 'missing';
export type ResultSort = 'roll' | 'merit';

export interface ResultCounts {
  all: number;
  passed: number;
  failed: number;
  missing: number;
  /** GPA 5.00 */
  five: number;
  /** "Pass rate" over students with every mark in. */
  rate: string;
  /** Average GPA of the students who passed. */
  avg: string;
}

export function resultCounts(students: readonly ClassResultsStudent[]): ResultCounts {
  let passed = 0;
  let failed = 0;
  let missing = 0;
  let five = 0;
  let sum = 0;
  for (const s of students) {
    if (s.state === 'passed') {
      passed++;
      sum += s.gpa ?? 0;
    } else if (s.state === 'failed') failed++;
    else missing++;
    if (s.gpa === 5) five++;
  }
  const graded = passed + failed;
  return {
    all: students.length,
    passed,
    failed,
    missing,
    five,
    rate: graded ? `${Math.round((passed * 100) / graded)}%` : '—',
    avg: passed ? (sum / passed).toFixed(2) : '—',
  };
}

export interface ResultChip {
  key: ResultFilter;
  label: string;
  count: number;
  tone?: 'red' | 'amber';
}

/** All and Passed always; Failed and Missing marks only when there are any. */
export function resultChips(c: ResultCounts): ResultChip[] {
  return [
    { key: 'all', label: 'All', count: c.all },
    { key: 'passed', label: 'Passed', count: c.passed },
    ...(c.failed
      ? [{ key: 'failed' as const, label: 'Failed', count: c.failed, tone: 'red' as const }]
      : []),
    ...(c.missing
      ? [
          {
            key: 'missing' as const,
            label: 'Missing marks',
            count: c.missing,
            tone: 'amber' as const,
          },
        ]
      : []),
  ];
}

/** The groups the class has, in the usual order (Science, Humanities, Commerce, others). */
export function groupsOf(students: readonly ClassResultsStudent[]): string[] {
  const set = new Set(students.map((s) => s.group ?? '').filter(Boolean));
  const known = GROUPS.filter((g) => set.has(g));
  const rest = [...set].filter((g) => !(GROUPS as readonly string[]).includes(g)).sort();
  return [...known, ...rest];
}

export const inGroup = (students: readonly ClassResultsStudent[], group: string) =>
  group ? students.filter((s) => (s.group ?? '') === group) : [...students];

/** The list: chip, then name or exact roll, then roll or merit order. */
export function shownStudents(
  students: readonly ClassResultsStudent[],
  f: { filter: ResultFilter; search: string; sort: ResultSort },
): ClassResultsStudent[] {
  const q = f.search.trim().toLowerCase();
  const list = students.filter(
    (s) =>
      (f.filter === 'all' || s.state === f.filter) &&
      (!q || s.name.toLowerCase().includes(q) || String(s.roll) === q),
  );
  if (f.sort === 'merit')
    list.sort(
      (a, b) =>
        (a.position ?? 1e9) - (b.position ?? 1e9) ||
        (b.gpa ?? -1) - (a.gpa ?? -1) ||
        a.roll - b.roll,
    );
  return list;
}

/* ------------------------------------------------------------------- rows */

export type LineTone = 'grey' | 'red' | 'amber';
export const LINE_FG: Record<LineTone, string> = { grey: MUTED, red: RED, amber: AMBER };

/** Under the name: "Science · Total 512/700", "Failed in Math", "Not entered: ICT". */
export function rowLine(s: ClassResultsStudent): { text: string; tone: LineTone } {
  if (s.state === 'missing') return { text: `Not entered: ${s.missing.join(', ')}`, tone: 'amber' };
  if (s.state === 'failed') return { text: `Failed in ${s.failed.join(', ')}`, tone: 'red' };
  const total = `Total ${s.total}/${s.full}`;
  return { text: s.group ? `${s.group} · ${total}` : total, tone: 'grey' };
}

export interface ResultRowView {
  id: number;
  studentId: number;
  roll: number;
  name: string;
  group: string;
  /** Roll, or the place when sorted by merit. */
  lead: string;
  line: string;
  lineTone: LineTone;
  gpa: string;
  gpaFg: string;
  /** "A+" / "F" / "2 missing" */
  badge: string;
  tint: Tint;
  /** Laptop table: "Passed" / "Failed in 2" / "1 not entered". */
  result: string;
  resultFg: string;
  /** "512/700" / "430 so far" */
  total: string;
  position: string;
}

export function resultRow(s: ClassResultsStudent, sort: ResultSort): ResultRowView {
  const line = rowLine(s);
  const pos = s.position ? ordinal(s.position) : '—';
  return {
    id: s.enrollmentId,
    studentId: s.studentId,
    roll: s.roll,
    name: s.name,
    group: s.group ?? '',
    lead: sort === 'merit' ? pos : String(s.roll),
    line: line.text,
    lineTone: line.tone,
    gpa: gpaText(s.gpa),
    gpaFg: s.gpa === null ? FAINT : s.state === 'failed' ? RED : INK,
    badge: s.state === 'missing' ? `${s.missing.length} missing` : (s.grade ?? '—'),
    tint: s.state === 'missing' ? MISSING_TINT : gradeTint(s.grade),
    result:
      s.state === 'passed'
        ? 'Passed'
        : s.state === 'failed'
          ? `Failed in ${s.failed.length}`
          : `${s.missing.length} not entered`,
    resultFg: s.state === 'passed' ? GREEN : s.state === 'failed' ? RED : AMBER,
    total: s.state === 'missing' ? `${s.total} so far` : `${s.total}/${s.full}`,
    position: pos,
  };
}

/* ----------------------------------------------------------------- status */

export interface StatusView {
  published: boolean;
  title: string;
  text: string;
  /** Admins only. */
  button: 'publish' | 'hide' | null;
}

/**
 * The status card (phone) / banner (wide). `justNow`: published from this screen a moment ago.
 * `complete`: students with every mark in.
 */
export function statusView(o: {
  exam: Exam;
  teacher: boolean;
  justNow: boolean;
  complete: number;
  all: number;
  classShort: string;
  wide: boolean;
}): StatusView {
  const { exam, teacher, wide } = o;
  const date = shortDate(exam.result_date);
  if (exam.visible) {
    const when = o.justNow
      ? 'Published just now'
      : date
        ? `Published ${wide ? 'on ' : ''}${date}`
        : 'Published';
    return {
      published: true,
      title: when,
      text: wide
        ? `Students, parents and the school website can see ${exam.exam_name} results.`
        : 'Students, parents and the website can see these.',
      button: teacher ? null : 'hide',
    };
  }
  if (teacher) {
    return {
      published: false,
      title: wide ? 'Not published yet' : 'Not published',
      text: wide
        ? `The admin publishes ${exam.exam_name} results${date ? ` on ${date}` : ''}. Until then only staff see them.`
        : `The admin publishes these${date ? ` on ${date}` : ''}.`,
      button: null,
    };
  }
  const due = date ? `Due ${wide ? 'on ' : ''}${date}` : 'No result date yet';
  return {
    published: false,
    title: wide ? 'Not published yet' : 'Not published',
    text: wide
      ? `${due}. ${o.complete} of ${o.all} students in ${o.classShort} have every mark in. Only staff see results until you publish.`
      : `${due} · ${o.complete} of ${o.all} students complete`,
    button: 'publish',
  };
}

/** Publish dialog: "Roll 4 Anika Tabassum: Physics, Chemistry". */
export const missingLines = (students: readonly ClassResultsStudent[]) =>
  students
    .filter((s) => s.state === 'missing')
    .map((s) => `Roll ${s.roll} ${s.name}: ${s.missing.join(', ')}`);

/* ---------------------------------------------------------------- student */

export interface StatView {
  label: string;
  value: string;
  fg: string;
}

export interface NoteView {
  tone: 'red' | 'amber' | 'grey';
  text: string;
}

export interface SubjectLineView {
  key: string;
  name: string;
  sub: string;
  subFg: string;
  mark: string;
  markFg: string;
  badge: string;
  tint: Tint;
}

/** "Roll 7 · Nine A · Science · 4th subject Higher Mathematics" */
export function studentMeta(s: ClassResultsStudent, classShort: string): string {
  const fourth = s.subjects.find((l) => l.fourth);
  return [`Roll ${s.roll}`, classShort, s.group, fourth ? `4th subject ${fourth.name}` : null]
    .filter(Boolean)
    .join(' · ');
}

export function studentStats(s: ClassResultsStudent, classSize: number): StatView[] {
  const failed = s.state === 'failed';
  return [
    { label: 'GPA', value: gpaText(s.gpa), fg: failed ? RED : INK },
    { label: 'Grade', value: s.grade ?? '—', fg: failed ? RED : INK },
    {
      label: 'Total',
      value: s.state === 'missing' ? `${s.total} so far` : `${s.total}/${s.full}`,
      fg: INK,
    },
    {
      label: 'Position',
      value: s.position ? `${ordinal(s.position)} of ${classSize}` : '—',
      fg: s.position ? INK : FAINT,
    },
  ];
}

export function studentNote(s: ClassResultsStudent): NoteView | null {
  if (s.state === 'failed')
    return {
      tone: 'red',
      text: `Failed in ${names(s.failed, ' and ')}. One F makes the GPA 0.00, and failed students get no position.`,
    };
  if (s.state === 'missing') {
    const n = s.missing.length;
    return {
      tone: 'amber',
      text: `${plural(n, 'subject')} ${n === 1 ? 'isn’t' : 'aren’t'} entered yet, so there’s no GPA or position. Enter them and the result fills in.`,
    };
  }
  return null;
}

/** Highest mark of each subject in the class (entered marks only). */
export function subjectHighest(students: readonly ClassResultsStudent[]): Map<number, number> {
  const hi = new Map<number, number>();
  for (const s of students)
    for (const l of s.subjects)
      if (l.mark !== null) hi.set(l.id, Math.max(hi.get(l.id) ?? 0, l.mark));
  return hi;
}

/** One subject of the student's exam marksheet. */
export function subjectLine(l: ClassResultsLine, highest: Map<number, number>): SubjectLineView {
  const missing = l.mark === null;
  const parts = l.parts.map((p) => `${p.label} ${p.mark ?? '—'}`).join(' · ');
  const hi = highest.get(l.id);
  const sub = missing
    ? l.parts.length && l.parts.some((p) => p.mark !== null)
      ? `${parts} · not all entered`
      : 'Not entered yet'
    : [parts, hi !== undefined ? `Highest ${hi}` : ''].filter(Boolean).join(' · ');
  return {
    key: String(l.id),
    name: l.fourth ? `${l.name} (4th)` : l.name,
    sub,
    subFg: missing ? AMBER : MUTED,
    mark: missing ? '—' : `${l.mark}/${l.full}`,
    markFg: missing ? FAINT : l.lg === 'F' ? RED : INK,
    badge: missing ? 'Not entered' : (l.lg ?? '—'),
    tint: missing ? MISSING_TINT : l.lg ? gradeTint(l.lg) : { bg: '#f1f5f9', fg: '#475569' },
  };
}

/* ------------------------------------------------------------- whole year */

const blank = (v: string | undefined) => !v || v === '-';

/** The whole-year marksheet (Year-End Promotion's session preview) as subject lines. */
export function yearLines(m: SessionMarksheet): SubjectLineView[] {
  const heads = sessionMarkHeads(m);
  return [...m.examRows, ...m.continuousRows].map((r, i) => {
    const exams = m.split ? heads.slice(0, -1) : heads;
    const sub = exams.map((h, k) => `${h} ${blank(r.marks[k]) ? '—' : r.marks[k]}`).join(' · ');
    const last = r.marks[r.marks.length - 1];
    const missing = blank(last);
    const mark = missing ? '—' : m.split ? last! : `${last}/${r.fullMark}`;
    const grade = blank(r.grade) ? null : r.grade;
    return {
      key: `${r.subject}-${i}`,
      name: r.subject,
      sub,
      subFg: missing ? AMBER : MUTED,
      mark,
      markFg: missing ? FAINT : grade === 'F' ? RED : INK,
      badge: grade ?? (missing ? 'Not entered' : '—'),
      tint: grade ? gradeTint(grade) : MISSING_TINT,
    };
  });
}

export function yearStats(m: SessionMarksheet): StatView[] {
  return [
    { label: 'Grand total', value: blank(m.grandTotal) ? '—' : m.grandTotal, fg: INK },
    { label: 'GPA', value: blank(m.gpa) ? '—' : m.gpa, fg: m.failed ? RED : INK },
    { label: 'Result', value: m.result ?? 'Not made yet', fg: m.result ? INK : MUTED },
    {
      label: 'Position',
      value: m.position ? ordinal(m.position) : '—',
      fg: m.position ? INK : FAINT,
    },
  ];
}

export const yearNote = (m: SessionMarksheet): NoteView | null =>
  m.result
    ? null
    : {
        tone: 'grey',
        text: `The year result and position are made on Year-end promotion, after the ${m.yearEndExam} marks are in.`,
      };

/* ------------------------------------------------------------ marks table */

/**
 * Short column heads for the marks table: "Mathematics" → "Math", "Higher Mathematics" →
 * "H.Math", "Bangla 1st Paper" → "Ban 1", "Religion and Moral Education" → "Rel".
 */
export function shortColumn(name: string): string {
  const paper = /^(.*?)\s+(\d)(?:st|nd|rd|th)\s+Paper$/i.exec(name.trim());
  const base = paper ? paper[1]! : name.trim();
  const words = base.split(/\s+/);
  let short: string;
  if (/^mathematics$/i.test(base)) short = 'Math';
  else if (/^higher mathematics$/i.test(base)) short = 'H.Math';
  else if (words.length === 1 && base.length <= 5) short = base;
  else short = words[0]!.slice(0, 3);
  return paper ? `${short} ${paper[2]}` : short;
}

const lineOf = (s: ClassResultsStudent, subjectId: number) =>
  s.subjects.find((l) => l.id === subjectId);
/** An F that fails the student (a 4th subject's F doesn't). */
const failsIn = (l: ClassResultsLine) => l.lg === 'F' && !l.fourth;

/** The subjects someone in the list takes, in the class's order: a group's own subjects. */
export function takenSubjects(
  subjects: readonly ClassResultsSubject[],
  students: readonly ClassResultsStudent[],
): ClassResultsSubject[] {
  const ids = new Set(students.flatMap((s) => s.subjects.map((l) => l.id)));
  return subjects.filter((x) => ids.has(x.id));
}

export interface SubjectStats {
  /** Rounded; null when no mark is in. */
  avg: number | null;
  highest: number | null;
  /** F grades that fail the student. */
  fails: number;
  missing: number;
  /** Students who don't take the subject. */
  notTaking: number;
}

/** One subject across the class: average, highest, F grades, not entered. */
export function subjectStats(
  students: readonly ClassResultsStudent[],
  subjectId: number,
): SubjectStats {
  const got: number[] = [];
  let fails = 0;
  let missing = 0;
  let notTaking = 0;
  for (const s of students) {
    const l = lineOf(s, subjectId);
    if (!l) notTaking++;
    else if (l.mark === null) missing++;
    else {
      got.push(l.mark);
      if (failsIn(l)) fails++;
    }
  }
  return {
    avg: got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : null,
    highest: got.length ? Math.max(...got) : null,
    fails,
    missing,
    notTaking,
  };
}

/** Sort key: the mark, then not entered, then not taken. */
const subjectKey = (s: ClassResultsStudent, subjectId: number) => {
  const l = lineOf(s, subjectId);
  return !l ? -2 : l.mark === null ? -1 : l.mark;
};

/** Highest mark first (not entered, then not taken, last; ties by roll). */
export const bySubject = (students: readonly ClassResultsStudent[], subjectId: number) =>
  [...students].sort(
    (a, b) => subjectKey(b, subjectId) - subjectKey(a, subjectId) || a.roll - b.roll,
  );

/** Each entered mark's rank in the subject (equal marks share a rank), by enrollment id. */
export function subjectRanks(
  students: readonly ClassResultsStudent[],
  subjectId: number,
): Map<number, number> {
  const ranks = new Map<number, number>();
  let rank = 0;
  let prev: number | null = null;
  bySubject(students, subjectId).forEach((s, i) => {
    const mark = lineOf(s, subjectId)?.mark;
    if (mark === null || mark === undefined) return;
    if (mark !== prev) {
      rank = i + 1;
      prev = mark;
    }
    ranks.set(s.enrollmentId, rank);
  });
  return ranks;
}

export const SORTED_BG = '#eff6ff';
const NOT_TAKEN = '#cbd5e1';

export interface SubjectCellView {
  /** The mark, "—" not entered, "·" not taken. */
  mark: string;
  /** "A+", "A · 4th", "Not in", or empty. */
  grade: string;
  fg: string;
  gradeFg: string;
  bold: boolean;
  bg: string | null;
}

/** One cell of the marks-by-subject table; `sorted` is the column the class is ranked by. */
export function subjectCell(
  s: ClassResultsStudent,
  subjectId: number,
  sorted = false,
): SubjectCellView {
  const tint = sorted ? SORTED_BG : null;
  const l = lineOf(s, subjectId);
  if (!l) return { mark: '·', grade: '', fg: NOT_TAKEN, gradeFg: NOT_TAKEN, bold: false, bg: tint };
  if (l.mark === null)
    return {
      mark: '—',
      grade: 'Not in',
      fg: AMBER,
      gradeFg: AMBER,
      bold: true,
      bg: MISSING_TINT.bg,
    };
  const f = failsIn(l);
  return {
    mark: String(l.mark),
    grade: l.lg ? `${l.lg}${l.fourth ? ' · 4th' : ''}` : '',
    fg: f ? RED : INK,
    gradeFg: f ? RED : l.lg ? gradeTint(l.lg).fg : MUTED,
    bold: f || sorted,
    bg: f ? '#fef2f2' : tint,
  };
}

/** The table's Total and GPA columns: "512" / "430 so far", "4.83" over "A+" / "2 missing". */
export function subjectRowEnd(s: ClassResultsStudent) {
  const missing = s.state === 'missing';
  return {
    total: missing ? `${s.total} so far` : String(s.total),
    gpa: gpaText(s.gpa),
    gpaFg: s.gpa === null ? FAINT : s.state === 'failed' ? RED : INK,
    grade: missing ? `${s.missing.length} missing` : (s.grade ?? ''),
    gradeFg: missing ? AMBER : s.grade ? gradeTint(s.grade).fg : MUTED,
  };
}

export interface SubjectMarkRow {
  id: number;
  roll: number;
  name: string;
  /** The roll, or the rank in the subject when sorted by marks. */
  lead: string;
  mark: string;
  fg: string;
  badge: string;
  tint: Tint;
  /** The mark against the full marks, 0 to 1. */
  ratio: number;
  bar: string;
  track: string;
  label: string;
}

/**
 * The phone's "By subject" list: the shown students who take the subject, by roll or by marks.
 * Ranks count the whole class (`ranked`), not just the students a search leaves.
 */
export function subjectMarkRows(
  shown: readonly ClassResultsStudent[],
  ranked: readonly ClassResultsStudent[],
  subject: ClassResultsSubject,
  sort: ResultSort,
): SubjectMarkRow[] {
  const takers = shown.filter((s) => lineOf(s, subject.id));
  const list = sort === 'merit' ? bySubject(takers, subject.id) : takers;
  const ranks = sort === 'merit' ? subjectRanks(ranked, subject.id) : null;
  return list.map((s) => {
    const l = lineOf(s, subject.id)!;
    const miss = l.mark === null;
    const f = failsIn(l);
    const rank = ranks?.get(s.enrollmentId);
    return {
      id: s.enrollmentId,
      roll: s.roll,
      name: s.name,
      lead: ranks ? (rank ? ordinal(rank) : '—') : String(s.roll),
      mark: miss ? '—' : String(l.mark),
      fg: miss ? AMBER : f ? RED : INK,
      badge: miss ? 'Not entered' : l.lg ? `${l.lg}${l.fourth ? ' · 4th' : ''}` : '—',
      tint: miss ? MISSING_TINT : gradeTint(l.lg),
      ratio: miss || !subject.full ? 0 : Math.min(1, l.mark! / subject.full),
      bar: f ? '#fb2c36' : INK,
      track: miss ? '#fef3c6' : '#f1f5f9',
      label: `${s.name}, roll ${s.roll}. ${subject.name} ${
        miss ? 'not entered' : `${l.mark} out of ${subject.full}${l.lg ? `, ${l.lg}` : ''}`
      }. Open result`,
    };
  });
}

/** "3 students don’t take Higher Mathematics, so they aren’t listed." */
export const notTakingNote = (n: number, subject: string) =>
  n > 0
    ? `${n} ${n > 1 ? 'students don’t' : 'student doesn’t'} take ${subject}, so they aren’t listed.`
    : '';

/* ------------------------------------------------------------- at a glance */

export function gradeSpread(students: readonly ClassResultsStudent[]) {
  const counts = new Map<string, number>();
  for (const s of students) if (s.grade) counts.set(s.grade, (counts.get(s.grade) ?? 0) + 1);
  const max = Math.max(1, ...counts.values());
  return GRADES.map((g) => ({
    grade: g,
    count: counts.get(g) ?? 0,
    ratio: (counts.get(g) ?? 0) / max,
  }));
}

/** Subjects with the most F grades (top 4). */
export function mostFailed(students: readonly ClassResultsStudent[]) {
  const counts = new Map<string, number>();
  for (const s of students) for (const f of s.failed) counts.set(f, (counts.get(f) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([name, n]) => ({ name, text: plural(n, 'student') }));
}

/** Positions 1 to 3 (ties included). */
export const topStudents = (students: readonly ClassResultsStudent[]) =>
  students
    .filter((s) => s.position !== null && s.position <= 3)
    .sort((a, b) => a.position! - b.position! || a.roll - b.roll);

/** Every subject has no mark at all: nothing entered for this exam yet. */
export const nothingEntered = (students: readonly ClassResultsStudent[]) =>
  students.length > 0 &&
  students.every(
    (s) => s.total === 0 && s.subjects.length > 0 && s.subjects.every((l) => l.mark === null),
  );
