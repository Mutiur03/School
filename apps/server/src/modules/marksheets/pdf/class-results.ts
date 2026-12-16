import {
  aggregatePaperMarks,
  calculateGPA,
  fillMissingSubjectMarks,
  getGradeByPercentage,
  type MarksheetSubject,
} from './grading.js';

/**
 * The class results page as JSON (GET /api/marksheets/classes/:class/results): one entry per
 * enrolled student with every subject's mark and grade, the GPA, what failed, what isn't
 * entered yet, and the student's place in the exam. Same grading as the class summary PDF.
 */
export interface ClassResultsSubject {
  id: number;
  name: string;
  full: number;
  /** Continuous assessment: a mark only, no grade and not part of the GPA. */
  continuous: boolean;
}

export interface ClassResultsPart {
  label: string;
  mark: number | null;
}

export interface ClassResultsLine {
  id: number;
  name: string;
  full: number;
  /** null = not entered (for a two-paper subject: either paper). */
  mark: number | null;
  lg: string | null;
  gp: number | null;
  /** CQ / MCQ / Prac, or a two-paper subject's papers. Empty when the mark is one number. */
  parts: ClassResultsPart[];
  fourth: boolean;
  continuous: boolean;
}

export type ClassResultsState = 'passed' | 'failed' | 'missing';

export interface ClassResultsStudent {
  enrollmentId: number;
  studentId: number;
  roll: number | null;
  name: string;
  section: string | null;
  group: string | null;
  state: ClassResultsState;
  /** Marks entered so far (exam subjects and continuous assessment). */
  total: number;
  full: number;
  /** null while marks are missing. */
  gpa: number | null;
  grade: string | null;
  /** Rank in the exam among passed students of the same section; null = no place. */
  position: number | null;
  failed: string[];
  missing: string[];
  subjects: ClassResultsLine[];
}

export interface ClassResults {
  subjects: ClassResultsSubject[];
  students: ClassResultsStudent[];
}

export function gradeForRow(row: any, classNum: number, fourthSubjectId: number | null) {
  const obtained = Number(row.marks);
  const fullMark = Number(row.full_mark || 100);
  const safeObtained = Number.isFinite(obtained) ? obtained : 0;
  const safeFull = Number.isFinite(fullMark) && fullMark > 0 ? fullMark : 100;
  const percentage = (safeObtained / safeFull) * 100;
  const isOptional = row.subject_id === fourthSubjectId;

  return getGradeByPercentage(percentage, {
    total: Number.isFinite(obtained) ? row.marks : 0,
    total_pass: row.pass_mark,
    cq: row.cq_marks,
    cq_pass: row.cq_pass_mark,
    mcq: row.mcq_marks,
    mcq_pass: row.mcq_pass_mark,
    pr: row.practical_marks,
    pr_pass: row.practical_pass_mark,
    className: classNum,
    isOptional,
    marking_scheme: row.marking_scheme,
  });
}

/** GPA → letter grade, as printed on the marksheets. */
export function gpaGrade(gpa: number): string {
  if (gpa >= 5) return 'A+';
  if (gpa >= 4) return 'A';
  if (gpa >= 3.5) return 'A-';
  if (gpa >= 3) return 'B';
  if (gpa >= 2) return 'C';
  if (gpa >= 1) return 'D';
  return 'F';
}

const finite = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** "Bangla 2nd Paper" → "2nd Paper" inside the Bangla line. */
const paperLabel = (name: string, parent: string) => {
  const rest = name.startsWith(parent) ? name.slice(parent.length).trim() : name;
  return rest || name;
};

function breakdownParts(row: any): ClassResultsPart[] {
  const parts: ClassResultsPart[] = [];
  if (Number(row.cq_mark) > 0) parts.push({ label: 'CQ', mark: finite(row.cq_marks) });
  if (Number(row.mcq_mark) > 0) parts.push({ label: 'MCQ', mark: finite(row.mcq_marks) });
  if (Number(row.practical_mark) > 0) {
    parts.push({ label: 'Prac', mark: finite(row.practical_marks) });
  }
  return parts.length > 1 ? parts : [];
}

type Enrollment = {
  id: number;
  roll: number | null;
  section: string | null;
  group: string | null;
  fourth_subject_id: number | null;
  student: { id: number; name: string };
  marks: any[];
};

/** Competition ranking (1, 2, 2, 4) by GPA, then total, within each section. */
function rank(students: ClassResultsStudent[]) {
  const bySection = new Map<string, ClassResultsStudent[]>();
  for (const s of students) {
    if (s.state !== 'passed') continue;
    const key = s.section ?? '';
    const list = bySection.get(key);
    if (list) list.push(s);
    else bySection.set(key, [s]);
  }
  for (const list of bySection.values()) {
    list.sort((a, b) => (b.gpa ?? 0) - (a.gpa ?? 0) || b.total - a.total);
    list.forEach((s, i) => {
      const prev = list[i - 1];
      s.position = prev && prev.gpa === s.gpa && prev.total === s.total ? prev.position : i + 1;
    });
  }
}

export function buildClassResults(opts: {
  enrollments: Enrollment[];
  subjects: MarksheetSubject[];
  applyBonus: boolean;
  cls: number;
  examId: number;
}): ClassResults {
  const { cls, applyBonus } = opts;
  const columns = new Map<number, ClassResultsSubject & { priority: number }>();
  const students: ClassResultsStudent[] = [];

  for (const e of opts.enrollments) {
    const filled = fillMissingSubjectMarks(e.marks ?? [], opts.subjects, e.group, {
      enrollment_id: e.id,
      exam_id: opts.examId,
      enrollment: e,
    });
    const aggregated = aggregatePaperMarks(filled);
    const fourthId = e.fourth_subject_id ?? null;
    const lines: ClassResultsLine[] = [];
    let total = 0;
    const missing: string[] = [];
    const failed: string[] = [];

    for (const row of aggregated) {
      const continuous = row.assessment_type !== 'exam';
      const id = row.subject_id as number;
      const full = Number(row.full_mark) || 0;
      let parts: ClassResultsPart[];
      let notEntered: string[];
      if (row.isGroup) {
        const papers = [...(row.papers ?? [])];
        parts = papers.map((p: any) => ({
          label: paperLabel(String(p.subject), String(row.subject)),
          mark: finite(p.marks),
        }));
        notEntered = papers.filter((p: any) => finite(p.marks) === null).map((p: any) => p.subject);
      } else {
        parts = breakdownParts(row);
        notEntered = finite(row.marks) === null ? [row.subject] : [];
      }
      missing.push(...notEntered);
      // Marks so far: a two-paper subject with one paper in counts that paper.
      total += finite(row.marks) ?? 0;
      const mark = notEntered.length ? null : finite(row.marks);
      const fourth = id === fourthId;
      let lg: string | null = null;
      let gp: number | null = null;
      if (!continuous && mark !== null) {
        const g = gradeForRow(row, cls, fourthId);
        lg = g.lg;
        gp = g.gp;
        if (g.lg === 'F' && !(fourth && applyBonus)) failed.push(row.subject);
      }
      if (!columns.has(id)) {
        columns.set(id, { id, name: row.subject, full, continuous, priority: row.priority ?? 0 });
      }
      lines.push({ id, name: row.subject, full, mark, lg, gp, parts, fourth, continuous });
    }

    // GPA as on the marksheet (a missing mark would count as 0, so none until all are in).
    const examRows = aggregated
      .filter((r: any) => r.assessment_type === 'exam')
      .map((r: any) => ({ ...r, marks: r.marks ?? 0 }));
    const { gpa } = calculateGPA(examRows, fourthId, applyBonus, cls);
    const full = lines.reduce((s, l) => s + l.full, 0);
    const state: ClassResultsState = missing.length
      ? 'missing'
      : failed.length
        ? 'failed'
        : 'passed';
    const roundedGpa = state === 'missing' ? null : Math.round(gpa * 100) / 100;

    students.push({
      enrollmentId: e.id,
      studentId: e.student.id,
      roll: e.roll,
      name: e.student.name,
      section: e.section,
      group: e.group,
      state,
      total,
      full,
      gpa: roundedGpa,
      grade: roundedGpa === null ? null : failed.length ? 'F' : gpaGrade(roundedGpa),
      position: null,
      failed,
      missing,
      subjects: lines,
    });
  }

  rank(students);
  students.sort(
    (a, b) =>
      (a.section ?? '').localeCompare(b.section ?? '') ||
      (a.roll ?? Number.MAX_SAFE_INTEGER) - (b.roll ?? Number.MAX_SAFE_INTEGER) ||
      a.name.localeCompare(b.name),
  );

  const subjects = [...columns.values()]
    .sort(
      (a, b) =>
        Number(a.continuous) - Number(b.continuous) || a.priority - b.priority || a.id - b.id,
    )
    .map(({ priority: _p, ...s }) => s);
  return { subjects, students };
}
