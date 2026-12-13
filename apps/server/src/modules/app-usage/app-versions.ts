import { Injectable } from '@nestjs/common';
import { env } from '@/config/env.js';

/** What the updates worker says about one native build (GET /app-version). */
export interface BuildInfo {
  /** Newest APK on the channel; null when none is released yet. */
  latest: { build: number; runtime: string | null; url: string } | null;
  /** Builds below this can't open the app. 0 = none blocked. */
  minSupported: number;
  /** This build's number; null when it was never recorded (built before the update prompt). */
  build: number | null;
}

export type VersionStatus = 'upToDate' | 'updateWaiting' | 'cantOpen' | 'unknown';

const CACHE_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 4000;

const posInt = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null);

/** The same rule as the app's own prompt (dashboard-expo features/app-update/model.ts). */
export function statusOf(info: BuildInfo | null, runtime: string | null): VersionStatus {
  if (!info || !runtime) return 'unknown';
  if (!info.latest || info.latest.runtime === runtime) return 'upToDate';
  if (info.build !== null && info.build < info.minSupported) return 'cantOpen';
  return 'updateWaiting';
}

/** Asks the updates worker about each (channel, runtime) in use. Cached a few minutes. */
@Injectable()
export class AppVersionSource {
  private readonly cache = new Map<string, { at: number; info: Promise<BuildInfo | null> }>();

  constructor(
    private readonly baseUrl: string = env.APP_UPDATES_URL,
    private readonly fetcher: typeof fetch = (...a) => fetch(...a),
    private readonly now: () => number = () => Date.now(),
  ) {}

  lookup(channel: string, runtime: string): Promise<BuildInfo | null> {
    const key = `${channel}\n${runtime}`;
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < CACHE_MS) return hit.info;
    const info = this.load(channel, runtime);
    this.cache.set(key, { at: this.now(), info });
    return info;
  }

  private async load(channel: string, runtime: string): Promise<BuildInfo | null> {
    const url = `${this.baseUrl.replace(/\/+$/, '')}/app-version?channel=${encodeURIComponent(channel)}&runtime=${encodeURIComponent(runtime)}`;
    try {
      const res = await this.fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) return null;
      const o = (await res.json()) as Record<string, any>;
      const l = o?.latest;
      const build = posInt(l?.build);
      const link = typeof l?.url === 'string' && l.url.startsWith('https://') ? l.url : null;
      return {
        latest:
          build && link
            ? { build, runtime: typeof l.runtime === 'string' ? l.runtime : null, url: link }
            : null,
        minSupported: posInt(o?.minSupported) ?? 0,
        build: posInt(o?.yours?.build),
      };
    } catch {
      return null;
    }
  }
}
