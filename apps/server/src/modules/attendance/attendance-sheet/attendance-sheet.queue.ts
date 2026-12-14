import { RabbitQueue } from '@/utils/rabbitQueue.js';

export type AttendanceSheetJob = {
  schoolId: number;
  year: number;
  month: number; // 1–12
  class: number;
  section: string;
};

export type AttendanceSheetQueue = RabbitQueue<AttendanceSheetJob>;

/** Inject with `@Inject(ATTENDANCE_SHEET_QUEUE) private readonly queue: AttendanceSheetQueue`. */
export const ATTENDANCE_SHEET_QUEUE = Symbol('ATTENDANCE_SHEET_QUEUE');

export const attendanceSheetQueueProvider = {
  provide: ATTENDANCE_SHEET_QUEUE,
  useFactory: (): AttendanceSheetQueue =>
    new RabbitQueue<AttendanceSheetJob>('attendanceSheetQueue'),
};

/** Closes the RabbitMQ connection when Nest shuts down. */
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
