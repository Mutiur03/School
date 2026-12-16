/**
 * Exams page (mockup artifact "Exams"): where each exam stands, worked out from its dates and
 * whether results are published, plus the marks-entered figures and the short labels the list,
 * the table and the exam's details use. Pure, so it is unit-tested.
 */
import type { Exam, ExamProgress } from '@/lib/api';

export type StageKey = 'upcoming' | 'running' | 'marks' | 'published';

export interface StageView {
  k: StageKey;
  label: string;
  note: string;
  fg: string;
  bg: string;
  bd: string;
  /** Bar colour on the year strip and the marks bar on phone cards. */
  bar: string;
}

export const STAGE_TONE: Record<StageKey, Omit<StageView, 'k' | 'note'>> = {
  upcoming: { label: 'Upcoming', fg: '#1447e6', bg: '#eff6ff', bd: '#bedbff', bar: '#93c5fd' },
  running: { label: 'Running', fg: '#7e2a0c', bg: '#fff7ed', bd: '#ffd6a8', bar: '#fb923c' },
  marks: { label: 'Marks entry', fg: '#7b3306', bg: '#fffbeb', bd: '#fee685', bar: '#f59e0b' },
  published: { label: 'Published', fg: '#006045', bg: '#ecfdf5', bd: '#a4f4cf', bar: '#10b981' },
};

export const STAGE_ORDER: readonly StageKey[] = ['upcoming', 'running', 'marks', 'published'];

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** `2026-03-04` → `4 Mar`. */
export function dm(s: string): string {
  if (!YMD.test(s)) return '—';
  const [, m, d] = s.split('-').map(Number);
  return `${d} ${MON[m! - 1]}`;
}

/** `2026-03-04` → `4 Mar 2026`; empty → `—`. */
export const dmy = (s: string | null | undefined) => (s && YMD.test(s) ? `${dm(s)} ${s.slice(0, 4)}` : '—');

const utc = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
};

/** Whole days from `a` to `b` (negative when `b` is earlier). */
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 864e5);

/** "2 Mar – 14 Mar", with the end year when the exam runs into the next year. */
export function examRange(e: Pick<Exam, 'start_date' | 'end_date'>): string {
  if (!YMD.test(e.start_date)) return '—';
  if (!YMD.test(e.end_date)) return dm(e.start_date);
  const sameYear = e.start_date.slice(0, 4) === e.end_date.slice(0, 4);
  return `${dm(e.start_date)} – ${dm(e.end_date)}${sameYear ? '' : ` ${e.end_date.slice(0, 4)}`}`;
}

/** Upcoming before the first day, Running to the last day, then Marks entry until published. */
export function examStage(e: Exam, today: string): StageView {
  const make = (k: StageKey, note: string): StageView => ({ k, note, ...STAGE_TONE[k] });
  if (today < e.start_date) {
    const d = daysBetween(today, e.start_date);
    return make('upcoming', d === 1 ? 'Starts tomorrow' : `Starts in ${d} days`);
  }
  if (today <= e.end_date) {
    const a = daysBetween(e.start_date, today) + 1;
    const b = daysBetween(e.start_date, e.end_date) + 1;
    return make('running', `Day ${a} of ${b}`);
  }
  if (!e.visible) {
    const left = daysBetween(today, e.result_date);
    return make(
      'marks',
      left > 0
        ? `Result date in ${left} ${left === 1 ? 'day' : 'days'}`
        : left === 0
          ? 'Result date is today'
          : `Result date was ${dm(e.result_date)}`,
    );
  }
  return make('published', `Results out since ${dm(e.result_date)}`);
}

export interface ProgressRow {
  cls: number;
  done: number;
  all: number;
  /** 0–1 */
  ratio: number;
  left: number;
}

export interface ProgressView {
  rows: ProgressRow[];
  done: number;
  all: number;
  /** Whole percent. */
  pct: number;
  marks: number;
  complete: boolean;
  none: boolean;
  /** Classes still missing marks. */
  short: ProgressRow[];
}

/** Students with every mark in, per class of the exam (classes the server didn't count read 0 of 0). */
export function progressView(levels: readonly number[], p: ExamProgress | undefined): ProgressView {
  const rows = levels.map((cls) => {
    const c = p?.classes.find((x) => x.class === cls);
    const all = c?.students ?? 0;
    const done = Math.min(c?.complete ?? 0, all);
    return { cls, done, all, ratio: all ? done / all : 0, left: all - done };
  });
  const done = rows.reduce((n, r) => n + r.done, 0);
  const all = rows.reduce((n, r) => n + r.all, 0);
  return {
    rows,
    done,
    all,
    pct: all ? Math.round((done * 100) / all) : 0,
    marks: p?.marks ?? 0,
    complete: all > 0 && done === all,
    none: done === 0,
    short: rows.filter((r) => r.left > 0),
  };
}

/** "Six to Ten", "Ten only", "Six, Eight". `short` gives the class's short name. */
export function classSpan(levels: readonly number[], short: (c: number) => string): string {
  const lv = [...levels].sort((a, b) => a - b);
  if (!lv.length) return 'No classes';
  if (lv.length === 1) return `${short(lv[0]!)} only`;
  const run = lv.every((c, i) => i === 0 || c === lv[i - 1]! + 1);
  if (run && lv.length > 2) return `${short(lv[0]!)} to ${short(lv[lv.length - 1]!)}`;
  return lv.map(short).join(', ');
}

/** One year later, same month and day (29 Feb → 28 Feb). */
export function bumpYear(s: string): string {
  if (!YMD.test(s)) return s;
  const y = Number(s.slice(0, 4)) + 1;
  const md = s.slice(5) === '02-29' ? '02-28' : s.slice(5);
  return `${y}-${md}`;
}

/** Position on the year strip, 0–100 (%), clamped to the session year. */
export function yearPos(s: string, year: number): number {
  const y0 = Date.UTC(year, 0, 1);
  const span = Date.UTC(year + 1, 0, 1) - y0;
  return Math.max(0, Math.min(100, ((utc(s) - y0) * 100) / span));
}

/** Year chips / segments: next year, this year and two back, plus any year that has exams. */
export function sessionYearChoices(exams: readonly Exam[], current: number): number[] {
  const years = new Set<number>([current + 1, current, current - 1, current - 2]);
  for (const e of exams) if (e.exam_year) years.add(e.exam_year);
  return [...years].sort((a, b) => b - a);
}
