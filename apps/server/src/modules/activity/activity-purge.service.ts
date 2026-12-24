import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { runWithRlsContext } from '@/config/rlsContextStore.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../common/prisma.module.js';

const PURGE_EVERY_MS = 60 * 60 * 1000;

/** Hourly removal of entries older than a year. Idempotent, so every instance may run it. */
@Injectable()
export class ActivityPurgeService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ActivityPurgeService.name);
  private timer?: NodeJS.Timeout;

  constructor(@Inject(PRISMA) private readonly db: PrismaClient) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.run(), PURGE_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async run(now = new Date()) {
    const limit = new Date(now);
    limit.setFullYear(limit.getFullYear() - 1);
    try {
      const { count } = await runWithRlsContext({ isSuperAdmin: true }, async () =>
        this.db.activity_logs.deleteMany({ where: { created_at: { lt: limit } } }),
      );
      if (count) this.log.log(`Removed ${count} activity entries older than a year`);
    } catch (error) {
      this.log.error('Activity purge failed', error);
    }
  }
}
