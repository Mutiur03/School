import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import logger from '@/utils/logger.js';
import { drainRabbitQueue, startRabbitWorker } from '@/utils/rabbitWorker.js';
import { AttendanceSheetJobsService } from './attendance-sheet-jobs.service.js';
import { ATTENDANCE_SHEET_QUEUE } from './attendance-sheet.queue.js';
import type { AttendanceSheetQueue } from './attendance-sheet.queue.js';

const parsed = Number(process.env.ATTENDANCE_SHEET_WORKER_CONCURRENCY);
const CONCURRENCY = Math.max(1, Number.isFinite(parsed) && parsed > 0 ? parsed : 1);
const DRAIN_TIMEOUT_MS = Number(
  process.env.ATTENDANCE_SHEET_DRAIN_TIMEOUT_MS || String(3 * 60 * 1000),
);

/** RabbitMQ consumer for attendance sheet jobs. Not auto-started: worker.ts calls start() (specs boot the app without it). */
@Injectable()
export class AttendanceSheetWorker implements OnModuleDestroy {
  private started = false;
  private drained = false;

  constructor(
    @Inject(ATTENDANCE_SHEET_QUEUE) private readonly queue: AttendanceSheetQueue,
    private readonly jobs: AttendanceSheetJobsService,
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;

    startRabbitWorker({
      queue: this.queue,
      name: 'attendance-sheet',
      concurrency: CONCURRENCY,
      process: async (job) => {
        const d = job.data;
        logger.debug('[attendance-sheet] worker: picked up job', {
          jobId: job.id,
          year: d?.year,
          month: d?.month,
          class: d?.class,
          section: d?.section,
        });
        await this.jobs.processJob(job.data);
      },
      onStarted: async () => {
        try {
          await this.jobs.recover();
          await this.jobs.enqueueMissingHistorySheets();
          await this.jobs.pinEndedMonthSnapshots();
          await this.jobs.applyDesignVersionBumpIfNeeded();
        } catch (e) {
          logger.warn('Attendance sheet recovery / history backfill failed', {
            error: e instanceof Error ? e.message : String(e),
          });
          throw e;
        }
      },
    });
  }

  /** Pause local processing and wait for in-flight jobs (graceful shutdown). */
  drain(timeoutMs: number = DRAIN_TIMEOUT_MS): Promise<void> {
    if (this.drained) return Promise.resolve();
    this.drained = true;
    return drainRabbitQueue(this.queue, 'attendance-sheet', timeoutMs);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.started) await this.drain();
  }
}
