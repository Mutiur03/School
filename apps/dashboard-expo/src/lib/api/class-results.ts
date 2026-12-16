/**
 * The results page's data, verified against apps/server/src/modules/marksheets/pdf/class-results.ts:
 *
 *   GET /api/marksheets/classes/:class/results?year&exam[&section]   admin/teacher (teachers: their
 *       sections; 403 otherwise). Every enrolled student with each subject's mark and grade, the
 *       GPA, what failed, what isn't entered yet, and the rank in the exam per section.
 *
 * Grading is the marksheets': one F makes the GPA 0.00; a missing mark means no GPA and no place.
 */
import { isObj, num, numOrNull, objArray, parseError, str, strOrNull } from './parse';

export const classResultsPath = (cls: number) => `/api/marksheets/classes/${cls}/results`;

export interface ClassResultsSubject {
  id: number;
  name: string;
  full: number;
  continuous: boolean;
}

export interface ClassResultsLine extends ClassResultsSubject {
  /** null = not entered. */
  mark: number | null;
  lg: string | null;
  gp: number | null;
  /** CQ / MCQ / Prac, or a two-paper subject's papers (empty when the mark is one number). */
  parts: { label: string; mark: number | null }[];
  fourth: boolean;
}

export type ResultState = 'passed' | 'failed' | 'missing';

export interface ClassResultsStudent {
  enrollmentId: number;
  studentId: number;
  roll: number;
  name: string;
  section: string;
  group: string | null;
  state: ResultState;
  /** Marks so far. */
  total: number;
  full: number;
  gpa: number | null;
  grade: string | null;
  position: number | null;
  failed: string[];
  missing: string[];
  subjects: ClassResultsLine[];
}

export interface ClassResults {
  subjects: ClassResultsSubject[];
  students: ClassResultsStudent[];
}

const STATES: readonly ResultState[] = ['passed', 'failed', 'missing'];
const strings = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

function subject(s: Record<string, unknown>): ClassResultsSubject {
  return { id: num(s.id), name: str(s.name), full: num(s.full), continuous: s.continuous === true };
}

export function parseClassResults(v: unknown, path: string): ClassResults {
  if (!isObj(v)) throw parseError(path);
  return {
    subjects: objArray(v.subjects ?? [], path).map(subject),
    students: objArray(v.students ?? [], path).map((s) => {
      const state = STATES.find((x) => x === s.state) ?? 'missing';
      return {
        enrollmentId: num(s.enrollmentId),
        studentId: num(s.studentId),
        roll: num(s.roll),
        name: str(s.name),
        section: str(s.section),
        group: strOrNull(s.group),
        state,
        total: num(s.total),
        full: num(s.full),
        gpa: numOrNull(s.gpa),
        grade: strOrNull(s.grade),
        position: numOrNull(s.position),
        failed: strings(s.failed),
        missing: strings(s.missing),
        subjects: objArray(s.subjects ?? [], path).map((l) => ({
          ...subject(l),
          mark: numOrNull(l.mark),
          lg: strOrNull(l.lg),
          gp: numOrNull(l.gp),
          parts: objArray(l.parts ?? [], path).map((p) => ({
            label: str(p.label),
            mark: numOrNull(p.mark),
          })),
          fourth: l.fourth === true,
        })),
      };
    }),
  };
}
