/**
 * The few figures a result is known by (GPA, passed or not, total, position), read from the same
 * sheets the marksheet uses: the exam's own sheet, or the session sheet for a year-end exam.
 * The query options share their keys with those sheets, so opening the result needs no new request.
 */
import { isApiError, type ExamSheet } from '@/lib/api';
import type { MarksApi } from '@/lib/api/marks';
import type { PromotionsApi, SessionMarksheet } from '@/lib/api/promotions';
import { privateQueryKey } from '@/tenant/query-keys';

export interface ResultSummary {
  gpa: string;
  /** Passed / Failed / Withheld; null while the year's results aren't generated yet. */
  result: string | null;
  failed: boolean;
  failCount: number;
  total: string;
  position: number | null;
}

/** null when the exam has no marks for this student. */
export const examSummary = (m: ExamSheet | null | undefined): ResultSummary | null =>
  m?.rows.length
    ? {
        gpa: m.gpa,
        result: m.is_failed ? 'Failed' : 'Passed',
        failed: m.is_failed,
        failCount: m.fail_count,
        total: String(m.grand_total),
        position: null,
      }
    : null;

export const sessionSummary = (m: SessionMarksheet | null | undefined): ResultSummary | null =>
  m?.examRows.length
    ? {
        gpa: m.gpa,
        result: m.result,
        failed: m.failed,
        failCount: m.failCount,
        total: m.grandTotal,
        position: m.position,
      }
    : null;

interface Apis {
  marks: MarksApi;
  promotions: PromotionsApi;
}
interface ExamOf {
  studentId: number;
  year: number;
  exam: string;
}

export const examSheetQuery = (api: Apis, tenant: string, p: ExamOf) => ({
  queryKey: privateQueryKey(tenant, 'exam-marksheet', p.studentId, p.year, p.exam),
  queryFn: ({ signal }: { signal?: AbortSignal }) => api.marks.examSheet(p, signal),
});

export const sessionSheetQuery = (api: Apis, tenant: string, p: Omit<ExamOf, 'exam'>) => ({
  queryKey: privateQueryKey(tenant, 'session-marksheet', p.studentId, p.year),
  queryFn: ({ signal }: { signal?: AbortSignal }) =>
    api.promotions.sessionPreview(p.studentId, p.year, signal),
});

/** A 4xx (not published, or no marks for this exam) means there is nothing to show. */
export const orNoResult = (e: unknown): null => {
  if (isApiError(e) && e.status != null && e.status < 500) return null;
  throw e;
};

/** Green for passed, red for failed, plain for anything else. */
export const resultTone = (s: Pick<ResultSummary, 'result' | 'failed'>) =>
  s.failed ? 'red' : s.result === 'Passed' ? 'green' : undefined;
