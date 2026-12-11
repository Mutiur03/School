import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../common/prisma.module.js';
import { AuthSessionStore } from './auth-sessions.js';

const PURGE_EVERY_MS = 60 * 60 * 1000;

/** Hourly cleanup of rotated and long-expired auth_sessions rows. Idempotent, so every instance may run it. */
@Injectable()
export class AuthSessionsPurgeService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(AuthSessionsPurgeService.name);
  private readonly sessions: AuthSessionStore;
  private timer?: NodeJS.Timeout;

  constructor(@Inject(PRISMA) prisma: PrismaClient) {
    this.sessions = new AuthSessionStore(prisma);
  }

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.run(), PURGE_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async run() {
    try {
      const { count } = await this.sessions.purge();
      if (count) this.log.log(`Purged ${count} stale auth sessions`);
    } catch (error) {
      this.log.error('Auth session purge failed', error);
    }
  }
}
