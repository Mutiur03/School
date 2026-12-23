import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import type Redis from 'ioredis';
import logger from '@/utils/logger.js';
import { drainRabbitQueue, startRabbitWorker } from '@/utils/rabbitWorker.js';
import { REDIS } from '../../../common/redis.module.js';
import { MARKSHEET_PROGRESS_CHANNEL } from '../progress/marksheet-progress.channel.js';
import type { MarksheetProgressMessage } from '../progress/marksheet-progress.channel.js';
import { MarksheetJobsService } from './marksheet-jobs.service.js';
import { MARKSHEET_QUEUE } from './marksheet.queue.js';
import type { MarksheetQueue } from './marksheet.queue.js';

const parsed = Number(process.env.MARKSHEET_WORKER_CONCURRENCY);
const CONCURRENCY = Math.max(1, Number.isFinite(parsed) && parsed > 0 ? parsed : 1);
const DRAIN_TIMEOUT_MS = Number(process.env.MARKSHEET_DRAIN_TIMEOUT_MS || String(3 * 60 * 1000));

/** RabbitMQ consumer for marksheet jobs. Not auto-started: worker.ts calls start() (specs boot the app without it). */
@Injectable()
export class MarksheetWorker implements OnModuleDestroy {
  private started = false;
  private drained = false;

  constructor(
    @Inject(MARKSHEET_QUEUE) private readonly queue: MarksheetQueue,
    private readonly jobs: MarksheetJobsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;

    startRabbitWorker({
      queue: this.queue,
      name: 'marksheet',
      concurrency: CONCURRENCY,
      process: async (job) => {
        const d: any = job.data;
        logger.debug('[marksheet] worker: picked up job', {
          jobId: job.id,
          kind: d?.kind ?? 'student',
          examId: d?.examId,
          target:
            d?.kind === 'bundle'
              ? `class-${d?.class}:${d?.bundleSection ?? 'ALL'}`
              : d?.kind === 'session-student'
                ? `session-${d?.studentId}`
                : d?.kind === 'session-year'
                  ? `session-year-${d?.year}`
                  : d?.studentId,
        });
        try {
          await this.jobs.processJob(job.data, job.redelivered);
        } finally {
          // Signal only; the gateway re-counts from the DB, so a lost message cannot skew the number.
          const { schoolId } = job.data;
          const msg: MarksheetProgressMessage =
            'examId' in job.data
              ? { schoolId, examId: job.data.examId }
              : { schoolId, year: job.data.year };
          this.redis
            .publish(MARKSHEET_PROGRESS_CHANNEL, JSON.stringify(msg))
            .catch(() => undefined);
        }
      },
      onStarted: async () => {
        try {
          await this.jobs.recover();
          await this.jobs.applyDesignVersionBumpIfNeeded();
        } catch (e) {
          logger.warn('Marksheet recovery / design bump failed', {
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
    return drainRabbitQueue(this.queue, 'marksheet', timeoutMs);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.started) await this.drain();
  }
}
