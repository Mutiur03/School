/**
 * Records who uses the app and on which build, for the platform App usage page. Called from the
 * auth guard on every authenticated school request (not super admins), fire-and-forget: Redis or
 * DB trouble never blocks or fails the request.
 *
 * - app_active_days: one row per person, Dhaka day and client (native app or web). Redis keeps
 *   it to one write per person and day.
 * - app_active_hours: per person, Dhaka hour and client, with a bit per active minute: the
 *   busy-hours grid and each person's active time.
 * - app_devices: one row per install (X-Device-Id) and person, with the build the native app
 *   says it runs (X-App-Channel / X-App-Runtime / X-App-Update). At most one write per hour per
 *   install, person and build; a new build writes at once.
 */
import type { NodeRequest as Request } from '@nestjs/platform-node';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import { runWithRlsContext } from '@/config/rlsContextStore.js';

export interface UsageOwner {
  role: string;
  userId: number;
  schoolId: number;
}

/** The one Redis call this needs (ioredis `set key value EX ttl NX`). */
export interface ThrottleStore {
  set(key: string, value: string, ex: 'EX', ttl: number, nx: 'NX'): Promise<string | null>;
  del(key: string): Promise<unknown>;
}

type Db = Pick<PrismaClient, 'app_devices' | 'app_active_days'>;

const DAY_TTL_S = 26 * 60 * 60;
const MINUTE_TTL_S = 2 * 60;
const DEVICE_TTL_S = 60 * 60;
const SAFE = /^[A-Za-z0-9._-]{1,128}$/;
const DEVICE_ID = /^[A-Za-z0-9_-]{16,64}$/;

const header = (req: Request, name: string) => {
  const v = req.headers[name];
  return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
};
const safe = (v: string | undefined, max: number) =>
  v && SAFE.test(v) && v.length <= max ? v : null;
const text = (v: string | undefined, max: number) =>
  v
    ?.replace(/[^\x20-\x7e]/g, '')
    .trim()
    .slice(0, max) || undefined;

/** Calendar day in Asia/Dhaka (UTC+6, no daylight saving), as YYYY-MM-DD. */
export const dhakaDay = (at: Date) =>
  new Date(at.getTime() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** What the native app says about its build. Nulls when a header is missing or malformed. */
export function appBuildOf(req: Request) {
  return {
    channel: safe(header(req, 'x-app-channel'), 32),
    runtime: safe(header(req, 'x-app-runtime'), 128),
    updateId: safe(header(req, 'x-app-update'), 64),
  };
}

export async function recordAppUse(
  db: Db,
  store: ThrottleStore,
  req: Request,
  owner: UsageOwner,
  now: Date = new Date(),
): Promise<void> {
  const native = header(req, 'x-client') === 'native';
  const client = native ? 'native' : 'web';
  const day = dhakaDay(now);
  const who = `${owner.role}:${owner.userId}`;
  const inSchool = <T>(fn: () => Promise<T>) =>
    runWithRlsContext({ schoolId: owner.schoolId, isSuperAdmin: false }, async () => await fn());

  const dayKey = `app_day:${day}:${client}:${who}`;
  if ((await store.set(dayKey, '1', 'EX', DAY_TTL_S, 'NX')) === 'OK') {
    const key = {
      day: new Date(`${day}T00:00:00.000Z`),
      user_role: owner.role,
      user_id: owner.userId,
      client,
    };
    // A failed write must not leave the key behind, or the person is skipped for the day.
    await inSchool(() =>
      db.app_active_days.upsert({
        where: { day_user_role_user_id_client: key },
        create: { ...key, school_id: owner.schoolId },
        update: {},
      }),
    ).catch(async (e) => {
      await store.del(dayKey).catch(() => undefined);
      throw e;
    });
  }

  // One row per person and Dhaka hour; bit m of `minutes` is set once they made a request in
  // minute m. Redis lets one write through per person and minute.
  const dhaka = new Date(now.getTime() + 6 * 60 * 60 * 1000);
  const hour = dhaka.getUTCHours();
  const minute = dhaka.getUTCMinutes();
  const minuteKey = `app_min:${day}:${hour}:${minute}:${client}:${who}`;
  if ((await store.set(minuteKey, '1', 'EX', MINUTE_TTL_S, 'NX')) === 'OK') {
    const bit = 1n << BigInt(minute);
    const at = new Date(`${day}T00:00:00.000Z`);
    // A raw upsert (the bit is OR-ed in), so it runs in rlsTransaction: $queryRaw/$executeRaw
    // skip the RLS extension and the table forces RLS.
    await inSchool(() =>
      rlsTransaction(
        (tx) =>
          tx.$executeRaw`
            INSERT INTO "app_active_hours" ("day", "hour", "user_role", "user_id", "client", "school_id", "minutes")
            VALUES (${at}::date, ${hour}, ${owner.role}, ${owner.userId}, ${client}, ${owner.schoolId}, ${bit})
            ON CONFLICT ("day", "hour", "user_role", "user_id", "client")
            DO UPDATE SET "minutes" = "app_active_hours"."minutes" | ${bit}`,
      ),
    ).catch(async (e) => {
      await store.del(minuteKey).catch(() => undefined);
      throw e;
    });
  }

  const id = header(req, 'x-device-id');
  if (!native || !id || !DEVICE_ID.test(id)) return;
  const build = appBuildOf(req);
  const throttle = `app_dev:${id}:${who}:${build.runtime ?? ''}:${build.updateId ?? ''}`;
  if ((await store.set(throttle, '1', 'EX', DEVICE_TTL_S, 'NX')) !== 'OK') return;

  const name = text(header(req, 'x-device-name'), 100);
  const os = text(header(req, 'x-device-os'), 50);
  const type = header(req, 'x-device-type');
  const device = {
    ...(name ? { name } : {}),
    ...(os ? { os } : {}),
    ...(type === 'mobile' || type === 'tablet' ? { type } : {}),
  };
  // A build header that is missing keeps what was recorded before (an older build sends none).
  const seen = {
    last_seen_at: now,
    ...(Object.keys(device).length ? { device } : {}),
    ...(build.runtime ? { runtime: build.runtime, channel: build.channel } : {}),
    ...(build.updateId ? { update_id: build.updateId } : {}),
  };
  await inSchool(() =>
    db.app_devices.upsert({
      where: {
        device_id_user_role_user_id: {
          device_id: id,
          user_role: owner.role,
          user_id: owner.userId,
        },
      },
      create: {
        device_id: id,
        user_role: owner.role,
        user_id: owner.userId,
        school_id: owner.schoolId,
        first_seen_at: now,
        ...seen,
      },
      update: seen,
    }),
  ).catch(async (e) => {
    await store.del(throttle).catch(() => undefined);
    throw e;
  });
}
