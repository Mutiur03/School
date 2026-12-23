/**
 * One shape for the marks a student sees, from an exam's sheet, the session sheet of a year-end
 * exam, or the plain marks when neither can be read. No React, so it can be unit tested.
 */
import {
  isApiError,
  type ExamSheet,
  type ExamSheetPaper,
  type ExamSheetRow,
  type SubjectMark,
} from '@/lib/api';
import type { SessionMarksheet, SessionRow } from '@/lib/api/promotions';

export interface MarkLine {
  subject: string;
  /** Values under `MarksView.parts`; null = not entered. */
  parts: (string | null)[];
  marks: string | null;
  full: string | null;
  grade: string | null;
  gp: string | null;
  highest: string | null;
  /** Papers of a combined subject; its grade covers them all. */
  papers: Pick<MarkLine, 'subject' | 'parts' | 'marks' | 'full' | 'highest'>[];
}

export interface MarksTotal {
  label: string;
  marks: string;
  full: string | null;
  highest: string | null;
  /** Totals of each part (year-end exams: each exam's own total). */
  parts: (string | null)[];
}

export interface MarksView {
  /** What the marks are made of: CQ, MCQ and Practical, or the two exams of a session. */
  parts: string[];
  rows: MarkLine[];
  total: MarksTotal | null;
  /** Continuous assessment, with the grand total under it. */
  continuous: MarkLine[];
  grand: MarksTotal;
}

/** Asking again helps with a lost connection, not when the server says there is no such result. */
export const retryResult = (count: number, e: unknown) =>
  count < 3 && !(isApiError(e) && e.status != null && e.status < 500);

const val = (n: number | null | undefined) => (n == null ? null : String(n));
const cell = (s: string | undefined) => (!s || s === '-' ? null : s);

/** "Half Yearly" from "Half Yearly Exam", for column heads and lines. */
export const shortExam = (name: string) => name.replace(/\s+exam(ination)?s?$/i, '').trim() || name;

/** "1st Paper" for "Bangla 1st Paper" under Bangla. */
export const paperName = (paper: string, subject: string) =>
  paper.toLowerCase().startsWith(`${subject.toLowerCase()} `)
    ? paper.slice(subject.length + 1).trim() || paper
    : paper;

const fullOf = (r: ExamSheetRow): number | null => {
  if (r.full_mark) return r.full_mark;
  if (!r.papers.length || r.papers.some((p) => !p.full_mark)) return null;
  return r.papers.reduce((n, p) => n + p.full_mark!, 0);
};
const sumFull = (rows: readonly ExamSheetRow[]) => {
  const all = rows.map(fullOf);
  return all.some((n) => n === null) ? null : String(all.reduce<number>((a, n) => a + n!, 0));
};

export function examView(m: ExamSheet): MarksView {
  // Only the parts some subject has.
  const heads = (
    m.breakdown
      ? ([
          ['CQ', 'cq'],
          ['MCQ', 'mcq'],
          ['Practical', 'practical'],
        ] as const)
      : []
  ).filter(([, k]) => m.rows.some((r) => r[k] !== null || r.papers.some((p) => p[k] !== null)));
  const parts = (r: ExamSheetRow | ExamSheetPaper) => heads.map(([, k]) => val(r[k]));
  const line = (r: ExamSheetRow): MarkLine => ({
    subject: r.subject,
    parts: r.papers.length ? heads.map(() => null) : parts(r),
    marks: val(r.marks),
    full: val(fullOf(r)),
    grade: r.grade,
    gp: r.gp,
    highest: r.papers.length ? null : val(r.highest),
    papers: r.papers.map((p) => ({
      subject: paperName(p.subject, r.subject),
      parts: parts(p),
      marks: val(p.marks),
      full: val(p.full_mark),
      highest: val(p.highest),
    })),
  });
  const exam = m.rows.filter((r) => r.assessment_type !== 'continuous');
  const continuous = m.rows.filter((r) => r.assessment_type === 'continuous');
  const none = heads.map(() => null);
  const total: MarksTotal = {
    label: 'Total',
    marks: String(m.total),
    full: sumFull(exam),
    highest: val(m.class_highest_total),
    parts: none,
  };
  return {
    parts: heads.map(([h]) => h),
    rows: exam.map(line),
    total: continuous.length ? total : null,
    continuous: continuous.map(line),
    grand: {
      label: continuous.length ? 'Grand total' : 'Total',
      marks: String(m.grand_total),
      full: sumFull(m.rows),
      highest: val(m.class_highest_grand_total ?? m.class_highest_total),
      parts: none,
    },
  };
}

export function sessionView(m: SessionMarksheet): MarksView {
  // Two exams: [previous, year-end, both]. Otherwise the year-end marks alone.
  const heads = m.split ? [m.previousExam ?? 'Previous', m.yearEndExam].map(shortExam) : [];
  const parts = (marks: string[]) => heads.map((_, i) => cell(marks[i]));
  const last = (marks: string[]) => cell(marks[marks.length - 1]);
  const line = (r: SessionRow): MarkLine => ({
    subject: r.subject,
    parts: r.papers.length ? heads.map(() => null) : parts(r.marks),
    marks: last(r.marks),
    full: cell(r.fullMark),
    grade: cell(r.grade),
    gp: cell(r.gp),
    highest: r.papers.length ? null : cell(r.highestMark),
    papers: r.papers.map((p) => ({
      subject: paperName(p.subject, r.subject),
      parts: parts(p.marks),
      marks: last(p.marks),
      full: cell(p.fullMark),
      highest: cell(p.highestMark),
    })),
  });
  const more = m.continuousRows.length > 0;
  return {
    parts: heads,
    rows: m.examRows.map(line),
    total: more
      ? {
          label: 'Total',
          marks: last(m.totals) ?? '0',
          full: cell(m.totalFull),
          highest: cell(m.classHighestTotal),
          parts: parts(m.totals),
        }
      : null,
    continuous: m.continuousRows.map(line),
    grand: {
      label: 'Grand total',
      marks: m.grandTotal,
      full: cell(m.grandFull),
      highest: cell(m.classHighestGrandTotal),
      parts: more ? heads.map(() => null) : parts(m.totals),
    },
  };
}

/** The marks alone: no grades, no highest. */
export function plainView(rows: readonly SubjectMark[]): MarksView {
  return {
    parts: [],
    rows: rows.map((r) => ({
      subject: r.subject,
      parts: [],
      marks: val(r.marks),
      full: null,
      grade: null,
      gp: null,
      highest: null,
      papers: [],
    })),
    total: null,
    continuous: [],
    grand: {
      label: 'Total',
      marks: String(rows.reduce((n, r) => n + (r.marks ?? 0), 0)),
      full: null,
      highest: null,
      parts: [],
    },
  };
}

/** Phone: the grey lines under a subject. */
export function subLines(l: MarkLine, heads: readonly string[]): string[] {
  const made = (parts: readonly (string | null)[]) =>
    heads.flatMap((h, i) => (parts[i] ? [`${h} ${parts[i]}`] : []));
  const join = (xs: (string | null)[]) => xs.filter(Boolean).join(' · ');
  if (l.papers.length)
    return l.papers.map((p) =>
      join([
        `${p.subject} ${p.marks ?? '–'}`,
        ...made(p.parts),
        p.highest && `highest ${p.highest}`,
      ]),
    );
  return [
    join(made(l.parts)),
    join([l.gp && `Grade point ${l.gp}`, l.highest && `highest ${l.highest}`]),
  ].filter(Boolean);
}
