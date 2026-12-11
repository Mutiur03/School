import Bull from 'bull';

export type AttendanceSheetJob = {
  schoolId: number;
  year: number;
  month: number; // 1–12
  class: number;
  section: string;
};

export type AttendanceSheetQueue = Bull.Queue<AttendanceSheetJob>;

/** Inject with `@Inject(ATTENDANCE_SHEET_QUEUE) private readonly queue: AttendanceSheetQueue`. */
export const ATTENDANCE_SHEET_QUEUE = Symbol('ATTENDANCE_SHEET_QUEUE');

export const attendanceSheetQueueProvider = {
  provide: ATTENDANCE_SHEET_QUEUE,
  useFactory: (): AttendanceSheetQueue =>
    new Bull<AttendanceSheetJob>('attendanceSheetQueue', {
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
export const attendanceSheetQueueCloser = {
  provide: Symbol('ATTENDANCE_SHEET_QUEUE_CLOSER'),
  inject: [ATTENDANCE_SHEET_QUEUE],
  useFactory: (queue: AttendanceSheetQueue) => ({ onModuleDestroy: () => queue.close() }),
};

export const attendanceSheetJobId = (
  schoolId: number,
  year: number,
  month: number,
  cls: number,
  section: string,
) => `att:${schoolId}:${year}:${month}:${cls}:${section}`;
