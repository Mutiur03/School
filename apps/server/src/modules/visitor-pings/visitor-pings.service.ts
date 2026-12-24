import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { Gauge } from 'prom-client';
import { registry } from '../../common/metrics.js';
import { schoolNameOf } from '../../common/middleware/request-logger.middleware.js';

const MIN_INTERVAL_MS = 60_000;
const MAX_INTERVAL_MS = 5 * 60_000;
/** Busy schools ping less often, to stay near this many pings per second. */
const TARGET_PER_SECOND = 20;
/** A tab counts until it has missed about two pings. */
const MISSED = 2.5;
/** Memory guard against made-up ids. */
const MAX_TABS = 20_000;

/**
 * Public site tabs open now, per school.
 * ponytail: in this process's memory (one server process; a restart refills as tabs ping again,
 * within 1-5 min). Move to a Redis sorted set if the API ever runs as several processes.
 */
@Injectable()
export class VisitorPingsService implements OnModuleInit {
  private readonly schools = new Map<number, Map<string, number>>();

  onModuleInit(): void {
    const count = (schoolId: number) => this.count(schoolId);
    const schools = this.schools;
    new Gauge({
      name: 'live_visitors',
      help: 'Public site tabs open now',
      labelNames: ['school_id', 'school'],
      registers: [registry],
      collect() {
        this.reset();
        for (const id of schools.keys())
          this.set({ school_id: String(id), school: schoolNameOf(id) }, count(id));
      },
    });
  }

  /** Records the tab and says when it should ping again. */
  create(schoolId: number, id: string): { next_ms: number } {
    let tabs = this.schools.get(schoolId);
    if (!tabs) this.schools.set(schoolId, (tabs = new Map()));
    const next_ms = Math.min(
      MAX_INTERVAL_MS,
      Math.max(MIN_INTERVAL_MS, Math.round((tabs.size / TARGET_PER_SECOND) * 1000)),
    );
    if (tabs.has(id) || tabs.size < MAX_TABS) tabs.set(id, Date.now() + next_ms * MISSED);
    return { next_ms };
  }

  /** Tabs open now; drops the expired ones. Runs on every scrape (15 s). */
  count(schoolId: number): number {
    const tabs = this.schools.get(schoolId);
    if (!tabs) return 0;
    const now = Date.now();
    for (const [id, expires] of tabs) if (expires <= now) tabs.delete(id);
    return tabs.size;
  }
}
