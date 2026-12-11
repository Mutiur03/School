import Bull from 'bull';
import { ensureJobQueued } from '@/utils/bullQueue.js';

// Per-student marksheet. `kind` is optional for backward compatibility with
// jobs enqueued before bundles existed (absent kind => student).
export type StudentJob = {
  kind?: 'student';
  studentId: number;
  examId: number;
  examName: string;
  year: number;
  schoolId: number;
};

export type BundleJob = {
  kind: 'bundle';
  examId: number;
  examName: string;
  year: number;
  class: number;
  schoolId: number;
  /** "ALL" for admin whole class; single section or "A+B" for teacher scope. */
  bundleSection?: string;
};

export type SessionStudentJob = {
  kind: 'session-student';
  studentId: number;
  year: number;
  schoolId: number;
};

export type SessionYearJob = {
  kind: 'session-year';
  year: number;
  schoolId: number;
};

/** Re-generate saved pass/fail + ranks for a year (debounced, after marks/rules change). */
export type SessionResultsJob = {
  kind: 'session-results';
  year: number;
  schoolId: number;
  /** Also generate these classes even if never generated (their year-end exam was published). */
  classes?: number[];
  /** Re-create these classes' year-end marksheets even if no saved result changed (pass rule changed: the sheets' fingerprint includes it). */
  rerender?: number[];
};

export type MarksheetJob =
  StudentJob | BundleJob | SessionStudentJob | SessionYearJob | SessionResultsJob;

export type MarksheetQueue = Bull.Queue<MarksheetJob>;

/** Inject with `@Inject(MARKSHEET_QUEUE) private readonly queue: MarksheetQueue`. */
export const MARKSHEET_QUEUE = Symbol('MARKSHEET_QUEUE');

export const marksheetQueueProvider = {
  provide: MARKSHEET_QUEUE,
  useFactory: (): MarksheetQueue =>
    new Bull<MarksheetJob>('marksheetQueue', {
      redis: {
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: 6379,
        db: Number(process.env.REDIS_DB) || 0,
      },
      settings: {
        lockDuration: 5 * 60 * 1000,
        stalledInterval: 60 * 1000,
        maxStalledCount: 2,
      },
    }),
};

/** Closes the queue when the Nest app shuts down (`app.close()`), so specs and shutdown leave no open Redis handles. */
export const marksheetQueueCloser = {
  provide: Symbol('MARKSHEET_QUEUE_CLOSER'),
  inject: [MARKSHEET_QUEUE],
  useFactory: (queue: MarksheetQueue) => ({ onModuleDestroy: () => queue.close() }),
};

/**
 * Re-queue after the current handler finishes. Same jobId cannot be added while
 * the job is still `active`; retries briefly so a completed/failed orphan or a
 * race with Bull's completion bookkeeping does not leave the DB row pending.
 */
export async function ensureJobQueuedAfterDefer(
  queue: MarksheetQueue,
  data: MarksheetJob,
  id: string,
  priority: number,
  attempts = 5,
  delayMs = 100,
): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    if (i > 0) {
      await new Promise((r) => setTimeout(r, delayMs * i));
    }
    try {
      const existing = await queue.getJob(id);
      if (existing) {
        const state = await existing.getState();
        if (state === 'active') continue;
        if (state === 'waiting' || state === 'delayed') return true;
      }
      const added = await ensureJobQueued(queue, data, id, priority);
      if (added) return true;
    } catch {
      // Retry — Redis/Bull races during job completion are transient.
    }
  }
  return false;
}

export const jobId = (schoolId: number, examId: number, studentId: number) =>
  `ms:${schoolId}:${examId}:${studentId}`;

export const bundleJobId = (schoolId: number, examId: number, cls: number, bundleSection = 'ALL') =>
  `msb:${schoolId}:${examId}:${cls}:${bundleSection}`;

export const sessionStudentJobId = (schoolId: number, year: number, studentId: number) =>
  `mss:${schoolId}:${year}:${studentId}`;

export const sessionYearJobId = (schoolId: number, year: number) => `msy:${schoolId}:${year}`;
