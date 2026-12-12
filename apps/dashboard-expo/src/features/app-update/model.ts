/**
 * Pure part of the "new version" prompt (no native modules, unit-tested). The updates server
 * (workers/expo-updates, GET /app-version) says which APK is newest on this channel, the oldest
 * build still allowed, and this binary's build number, looked up by its runtime version.
 *
 * OTA updates keep JS current inside one binary; this is for when a newer binary (native change)
 * is out, which an old copy can never get by OTA.
 */

export interface LatestApk {
  build: number;
  runtime: string | null;
  sizeBytes: number | null;
  notes: string[];
  url: string;
}

export interface AppVersionInfo {
  latest: LatestApk | null;
  /** Builds below this must update before the app can be used. 0 = none blocked. */
  minSupported: number;
  /** null: this binary was never recorded (built before the prompt existed). */
  yours: { build: number; selfInstall: boolean } | null;
}

export type UpdateOffer =
  | { kind: 'none' }
  | {
      kind: 'soft' | 'blocked';
      latest: LatestApk;
      yourBuild: number | null;
      /** This binary may hand the APK to Android's installer itself (REQUEST_INSTALL_PACKAGES). */
      selfInstall: boolean;
    };

export const NO_OFFER: UpdateOffer = { kind: 'none' };

const posInt = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null;
const MAX_NOTE = 120;

/** Validates the server's answer; null when it is not one. */
export function parseAppVersion(json: unknown): AppVersionInfo | null {
  if (!json || typeof json !== 'object') return null;
  const o = json as Record<string, unknown>;
  const l = o.latest as Record<string, unknown> | null | undefined;
  let latest: LatestApk | null = null;
  if (l && typeof l === 'object') {
    const build = posInt(l.build);
    const url = typeof l.url === 'string' && l.url.startsWith('https://') ? l.url : null;
    if (build && url) {
      latest = {
        build,
        url,
        runtime: typeof l.runtime === 'string' ? l.runtime : null,
        sizeBytes: posInt(l.sizeBytes),
        notes: Array.isArray(l.notes)
          ? l.notes
              .filter((n): n is string => typeof n === 'string' && n.trim() !== '')
              .slice(0, 5)
              .map((n) => n.trim().slice(0, MAX_NOTE))
          : [],
      };
    }
  }
  const y = o.yours as Record<string, unknown> | null | undefined;
  const yourBuild = y && typeof y === 'object' ? posInt(y.build) : null;
  return {
    latest,
    minSupported: posInt(o.minSupported) ?? 0,
    yours: yourBuild ? { build: yourBuild, selfInstall: y?.selfInstall === true } : null,
  };
}

/**
 * none: no APK released, this binary is the latest (same runtime), or newer than what's offered.
 * blocked: this binary is recorded below minSupported. A binary that was never recorded is never
 * blocked: we can't tell how old it is.
 */
export function decideOffer(info: AppVersionInfo | null, myRuntime: string | null): UpdateOffer {
  const latest = info?.latest;
  if (!info || !latest || !myRuntime) return NO_OFFER;
  if (latest.runtime === myRuntime) return NO_OFFER;
  const yourBuild = info.yours?.build ?? null;
  if (yourBuild !== null && yourBuild >= latest.build) return NO_OFFER;
  const blocked = yourBuild !== null && info.minSupported > 0 && yourBuild < info.minSupported;
  return {
    kind: blocked ? 'blocked' : 'soft',
    latest,
    yourBuild,
    selfInstall: info.yours?.selfInstall === true,
  };
}

/** "Later" hides the launch prompt for this long; the dot and the menu row stay. */
export const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

export interface Snooze {
  build: number;
  until: number;
}

export function parseSnooze(raw: string | null): Snooze | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<Snooze>;
    return posInt(s.build) && typeof s.until === 'number'
      ? { build: s.build as number, until: s.until }
      : null;
  } catch {
    return null;
  }
}

/** Launch prompt: once per new build, again 3 days after Later. Never for a block (own screen). */
export function shouldPrompt(offer: UpdateOffer, snooze: Snooze | null, now: number): boolean {
  if (offer.kind !== 'soft') return false;
  return !(snooze && snooze.build === offer.latest.build && now < snooze.until);
}

/** "41 MB", "8.4 MB": what the download costs on a phone plan. */
export function formatMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb >= 10 ? Math.round(mb) : Math.max(0.1, Math.round(mb * 10) / 10)} MB`;
}

export function percent(written: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.max(0, Math.min(100, Math.floor((written / total) * 100)));
}

/** GET /app-version on the same server as the OTA manifest (app.config.ts updates.url). */
export function appVersionUrl(manifestUrl: string, channel: string, runtime: string): string {
  const base = manifestUrl.replace(/\/manifest\/?$/, '');
  return `${base}/app-version?channel=${encodeURIComponent(channel)}&runtime=${encodeURIComponent(runtime)}`;
}

/** Where the APK download stands. written/total are bytes; total 0 = not known yet. */
export type DownloadState =
  | { phase: 'idle' }
  | { phase: 'downloading' | 'paused' | 'failed'; written: number; total: number }
  | { phase: 'ready' };

export const IDLE: DownloadState = { phase: 'idle' };

/** Resume point found on disk at launch (the app was closed mid-download). */
export function stateFromDisk(onDisk: number, expected: number | null): DownloadState {
  if (onDisk <= 0) return IDLE;
  if (expected && onDisk === expected) return { phase: 'ready' };
  if (expected && onDisk > expected) return IDLE;
  return { phase: 'paused', written: onDisk, total: expected ?? 0 };
}
