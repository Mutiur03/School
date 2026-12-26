import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type Redis from 'ioredis';
import pg from 'pg';
import { env } from '@/config/env.js';
import { pgConnectionString } from '@/config/prisma.js';
import logger from '@/utils/logger.js';
import { REDIS } from '../../common/redis.module.js';
import { subscriptionCacheKey } from '../billing/billing.service.js';
import { schoolInfoKey } from '../school/school.service.js';

/** NOTIFY channel of the `live_*` triggers (migration live_change_triggers). */
export const LIVE_CHANNEL = 'live_changes';
const RETRY_MS = 5_000;
/** A dead TCP link raises no error on a connection that only listens, so ask regularly. */
const PING_MS = 30_000;

/** `schoolId` null = a table shared by every school. */
export type LiveChange = { schoolId: number | null; table: string };

export function parseChange(payload: string): LiveChange | null {
  const m = /^(\w+)\|(\d*)$/.exec(payload);
  return m ? { table: m[1]!, schoolId: m[2] ? Number(m[2]) : null } : null;
}

/**
 * Listens for committed writes and remembers when each table last changed, per school. The gateway
 * turns that into socket frames.
 */
@Injectable()
export class LiveChangesService implements OnModuleInit, OnModuleDestroy {
  /** Set by the gateway. */
  onChange: (change: LiveChange) => void = () => undefined;
  /** Set by the gateway: changes may have been missed, so clients must refetch everything. */
  onResync: () => void = () => undefined;

  private client?: pg.Client;
  private retry?: NodeJS.Timeout;
  private ping?: NodeJS.Timeout;
  private stopped = false;
  private everConnected = false;
  private listeningSince: number | null = null;
  // Bounded by tables × schools, so nothing expires.
  private readonly last = new Map<number | null, Map<string, number>>();

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  onModuleInit(): void {
    if (env.LIVE_UPDATES !== 'off') void this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.retry);
    clearInterval(this.ping);
    await this.client?.end().catch(() => undefined);
  }

  /** How long changes have been recorded without a gap. 0 while the listener is down. */
  coveredMs(now = Date.now()): number {
    return this.listeningSince === null ? 0 : now - this.listeningSince;
  }

  /** Table → ms since its last change, as one school sees it. null = the platform: every school. */
  ages(schoolId: number | null, now = Date.now()): Record<string, number> {
    const ages: Record<string, number> = {};
    for (const [school, tables] of this.last) {
      if (schoolId !== null && school !== null && school !== schoolId) continue;
      for (const [table, at] of tables) {
        ages[table] = Math.min(ages[table] ?? Infinity, now - at);
      }
    }
    return ages;
  }

  private async connect(): Promise<void> {
    const client = new pg.Client({
      connectionString: pgConnectionString(),
      keepAlive: true,
      connectionTimeoutMillis: 10_000,
      query_timeout: 10_000,
    });
    this.client = client;
    const lost = (reason: unknown) => {
      if (this.client !== client) return;
      this.client = undefined;
      this.listeningSince = null;
      clearInterval(this.ping);
      client.end().catch(() => undefined);
      if (this.stopped) return;
      logger.warn('Live change listener lost, retrying', { error: String(reason) });
      this.retry = setTimeout(() => void this.connect(), RETRY_MS);
    };
    client.on('error', lost);
    client.on('end', () => lost('connection ended'));
    client.on('notification', (n) => void this.receive(n.payload ?? ''));
    try {
      await client.connect();
      await client.query(`LISTEN ${LIVE_CHANNEL}`);
    } catch (e) {
      lost(e);
      return;
    }
    if (this.client !== client || this.stopped) return;
    this.listeningSince = Date.now();
    this.ping = setInterval(() => void client.query('SELECT 1').catch(lost), PING_MS);
    this.ping.unref();
    if (this.everConnected) this.onResync();
    this.everConnected = true;
  }

  private async receive(payload: string): Promise<void> {
    const change = parseChange(payload);
    if (!change) return;
    const at = Date.now();
    // Before anyone is told to refetch: NOTIFY arrives at commit, often ahead of the writing
    // service's own cache clear, and a refetch would then get the old copy.
    // ponytail: a read that started before the commit can still put the old row back (TTL 5 min);
    // version the cache keys if that is ever seen.
    const key = cachedAs(change);
    if (key) await this.redis.del(key).catch(() => undefined);
    let tables = this.last.get(change.schoolId);
    if (!tables) this.last.set(change.schoolId, (tables = new Map()));
    tables.set(change.table, at);
    this.onChange(change);
  }
}

/** The Redis copy a changed table feeds, for the two reads that stay cached. */
function cachedAs({ schoolId, table }: LiveChange): string | null {
  if (schoolId === null) return null;
  if (table === 'School' || table === 'school_classes') return schoolInfoKey(schoolId);
  if (table === 'school_subscriptions') return subscriptionCacheKey(schoolId);
  return null;
}
