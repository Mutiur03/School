import { Logger, type OnModuleDestroy } from '@nestjs/common';
import { FcmClient } from './fcm.client.js';

const EVERY_MS = 60 * 1000;

/**
 * Looks every minute for things that people's phones should be told about. The database holds what
 * is due, so nothing is lost when the worker restarts. Runs in the worker process (worker.ts calls
 * start()), and only where Firebase is set up.
 */
export abstract class PushSweep<T extends { id: number }> implements OnModuleDestroy {
  protected readonly log = new Logger(this.constructor.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  protected constructor(private readonly fcm: FcmClient) {}

  /** What to announce now, across schools. */
  protected abstract due(now: Date): Promise<T[]>;
  protected abstract announce(item: T, now: Date): Promise<void>;

  start() {
    if (!this.fcm.enabled) {
      this.log.log('FCM_SERVICE_ACCOUNT_BASE64 is not set: no push notifications');
      return;
    }
    this.timer = setInterval(() => void this.run(), EVERY_MS);
    void this.run();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async run(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      for (const item of await this.due(now)) {
        await this.announce(item, now).catch((error) =>
          this.log.error(`${item.id} was not announced`, error),
        );
      }
    } catch (error) {
      this.log.error('Looking for what to announce failed', error);
    } finally {
      this.running = false;
    }
  }
}
