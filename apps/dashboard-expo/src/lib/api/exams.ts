/**
 * Exam setup (Nest, apps/server/src/modules/exam):
 *
 *   GET    /api/exams                         every exam of the school, all years (public)
 *   GET    /api/exam-types                    admin; exam types the super admin gave this school
 *   POST   /api/exams { exams: [createExamSchema] }   admin (validated)
 *   GET    /api/exams/upload-url?filename&contentType, PUT /api/exams/:id/routine { key },
 *          DELETE /api/exams/:id/routine      admin (routine PDF)
 *   PATCH  /api/exams/:id (partial createExamSchema)  admin (validated)
 *   PATCH  /api/exams/:id/visibility { visible }      admin; publishes / hides results,
 *          data = { exam, queued } (queued = marksheets queued for generation)
 *   DELETE /api/exams/:id                     admin; removes its marks and cached marksheets
 *
 */
import type { ApiClient } from './client';
import { uploadViaPresign, type PickedFile } from './uploads';
import { bool, isObj, num, numOrNull, objArray, str, strOrNull, ymd } from './parse';

export interface Exam {
  id: number;
  exam_name: string;
  exam_year: number;
  levels: number[];
  visible: boolean;
  /** `YYYY-MM-DD` */
  start_date: string;
  end_date: string;
  result_date: string;
  return_date: string | null;
  exam_type_id: number | null;
  is_year_end: boolean;
  routine: string | null;
}

export interface ExamType {
  id: number;
  name: string;
  is_year_end: boolean;
  sort_order: number;
}

/** Body of addExam (one item) / updateExam; matches createExamSchema. */
export interface ExamInput {
  exam_type_id: number;
  exam_year: number;
  levels: number[];
  start_date: string;
  end_date: string;
  result_date: string;
  return_date?: string;
}

/** Per exam: marks entered, and students with every mark in per class. */
export interface ExamProgress {
  marks: number;
  classes: { class: number; students: number; complete: number }[];
}

export const EXAM_PATHS = {
  list: '/api/exams',
  overview: '/api/exams/overview',
  types: '/api/exam-types',
  add: '/api/exams',
  update: (id: number) => `/api/exams/${id}`,
  visibility: (id: number) => `/api/exams/${id}/visibility`,
  remove: (id: number) => `/api/exams/${id}`,
  routinePresign: '/api/exams/upload-url',
  routineSave: (id: number) => `/api/exams/${id}/routine`,
  routineRemove: (id: number) => `/api/exams/${id}/routine`,
  // Nest: uploaded result PDF per exam + class (replaces individual results for students).
  resultFilePresign: '/api/exam-result-files/upload-url',
  resultFile: (id: number, cls: number) => `/api/exam-result-files/${id}/${cls}`,
} as const;

/** What GET /api/exams/overview returns. */
export interface ExamsOverview {
  exams: Exam[];
  progress: Record<number, ExamProgress>;
  resultFiles: Record<number, ExamResultFile[]>;
}

/** Classes of an exam that have an uploaded result PDF. */
export interface ExamResultFile {
  class: number;
  file_name: string;
  key: string;
}

const levelsOf = (v: unknown) =>
  Array.isArray(v)
    ? [...new Set(v.map((x) => num(x, Number.NaN)).filter((x) => Number.isInteger(x)))].sort(
        (a, b) => a - b,
      )
    : [];

export function parseExams(v: unknown): Exam[] {
  return objArray(v, EXAM_PATHS.list).map((e) => ({
    id: num(e.id),
    exam_name: str(e.exam_name),
    exam_year: num(e.exam_year),
    levels: levelsOf(e.levels),
    visible: bool(e.visible),
    start_date: ymd(e.start_date),
    end_date: ymd(e.end_date),
    result_date: ymd(e.result_date),
    return_date: ymd(e.return_date) || null,
    exam_type_id: numOrNull(e.exam_type_id),
    is_year_end: bool(e.is_year_end),
    routine: strOrNull(e.routine),
  }));
}

export function parseExamTypes(v: unknown): ExamType[] {
  return objArray(v, EXAM_PATHS.types)
    .map((t) => ({
      id: num(t.id),
      name: str(t.name),
      is_year_end: bool(t.is_year_end),
      sort_order: num(t.sort_order),
    }))
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
}

/** Exams of one session, by start date (the web page's order). */
export const examsOfYear = (exams: readonly Exam[], year: number) =>
  exams
    .filter((e) => e.exam_year === year)
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id);

/**
 * Classes that have an exam this year but no year-end exam covering them
 * (exam-session-rail.tsx yearEndGaps): pass/fail and promotion need one per class.
 * `classes` narrows the check (default: every class any exam covers).
 */
export function yearEndGaps(exams: readonly Exam[], classes?: readonly number[]) {
  const all = [...new Set(exams.flatMap((e) => e.levels))].sort((a, b) => a - b);
  const active = classes ? all.filter((c) => classes.includes(c)) : all;
  const covered = new Set(exams.filter((e) => e.is_year_end).flatMap((e) => e.levels));
  return active.filter((c) => !covered.has(c));
}

/** Only the createExamSchema keys; an empty return date is left out (the web sends undefined). */
export function examBody(i: ExamInput): ExamInput {
  const body: ExamInput = {
    exam_type_id: i.exam_type_id,
    exam_year: i.exam_year,
    levels: [...new Set(i.levels)].sort((a, b) => a - b),
    start_date: i.start_date.trim(),
    end_date: i.end_date.trim(),
    result_date: i.result_date.trim(),
  };
  if (i.return_date?.trim()) body.return_date = i.return_date.trim();
  return body;
}

export function createExamsApi(client: ApiClient) {
  return {
    async list(signal?: AbortSignal) {
      return parseExams(await client.get(EXAM_PATHS.list, { signal }));
    },
    async types(signal?: AbortSignal) {
      return parseExamTypes(await client.get(EXAM_PATHS.types, { signal }));
    },
    async create(input: ExamInput): Promise<void> {
      await client.post<unknown>(EXAM_PATHS.add, { exams: [examBody(input)] });
    },
    /** Several exams in one go (copy last year's): the server takes the whole list at once. */
    async createMany(inputs: ExamInput[]): Promise<void> {
      await client.post<unknown>(EXAM_PATHS.add, { exams: inputs.map(examBody) });
    },
    /**
     * The exams page in one request: every exam, plus for the exams of `year` the marks progress
     * (once started, by `date` = the school's today) and the result PDFs, both by exam id.
     */
    async overview(year: number, date: string, signal?: AbortSignal): Promise<ExamsOverview> {
      const body = await client.get(EXAM_PATHS.overview, { query: { year, date }, signal });
      const o = isObj(body) ? body : {};
      const progress: Record<number, ExamProgress> = {};
      for (const p of objArray(o.progress ?? [], EXAM_PATHS.overview)) {
        progress[num(p.examId)] = {
          marks: num(p.marks),
          classes: objArray(p.classes ?? [], EXAM_PATHS.overview).map((r) => ({
            class: num(r.class),
            students: num(r.students),
            complete: num(r.complete),
          })),
        };
      }
      const resultFiles: Record<number, ExamResultFile[]> = {};
      for (const r of objArray(o.resultFiles ?? [], EXAM_PATHS.overview)) {
        (resultFiles[num(r.exam_id)] ??= []).push({
          class: num(r.class),
          file_name: str(r.file_name),
          key: str(r.key),
        });
      }
      return { exams: parseExams(o.exams ?? []), progress, resultFiles };
    },
    async update(id: number, input: ExamInput): Promise<void> {
      await client.patch<unknown>(EXAM_PATHS.update(id), examBody(input));
    },
    /** Publish / hide results. Returns how many marksheets were queued (0 when unknown). */
    async setVisibility(id: number, visible: boolean): Promise<{ queued: number }> {
      // `queued` sits inside `data` next to the exam, so read the raw body.
      const text = await client.patch<string>(
        EXAM_PATHS.visibility(id),
        { visible },
        { responseType: 'text' },
      );
      let queued = 0;
      try {
        const body: unknown = JSON.parse(text);
        if (isObj(body) && isObj(body.data)) queued = num(body.data.queued);
      } catch {
        // not JSON: fine, the request itself succeeded
      }
      return { queued };
    },
    async remove(id: number): Promise<void> {
      await client.delete<unknown>(EXAM_PATHS.remove(id));
    },
    /** Routine PDF (the web exam-workbench-card): presigned PUT, then save the key. */
    async uploadRoutine(id: number, file: PickedFile, fetchImpl?: typeof fetch): Promise<void> {
      if (file.type !== 'application/pdf') throw new Error('Routine must be a PDF');
      const key = await uploadViaPresign(client, EXAM_PATHS.routinePresign, file, {}, fetchImpl);
      await client.put<unknown>(EXAM_PATHS.routineSave(id), { key });
    },
    async removeRoutine(id: number): Promise<void> {
      await client.delete<unknown>(EXAM_PATHS.routineRemove(id));
    },
    /** Result PDF of one class: presigned PUT, then save the key (replaces an existing one). */
    async uploadResultFile(
      examId: number,
      cls: number,
      file: PickedFile,
      fetchImpl?: typeof fetch,
    ): Promise<void> {
      if (file.type !== 'application/pdf') throw new Error('Result must be a PDF');
      const key = await uploadViaPresign(client, EXAM_PATHS.resultFilePresign, file, {}, fetchImpl);
      await client.put<unknown>(EXAM_PATHS.resultFile(examId, cls), {
        key,
        fileName: file.name,
      });
    },
    async removeResultFile(examId: number, cls: number): Promise<void> {
      await client.delete<unknown>(EXAM_PATHS.resultFile(examId, cls));
    },
  };
}

export type ExamsApi = ReturnType<typeof createExamsApi>;
