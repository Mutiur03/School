import { jest } from '@jest/globals';
import type { ThrottleStore } from './app-usage.recorder.js';

type Fn = (args: any) => Promise<any>;
const daysUpsert = jest.fn<Fn>();
const hoursExec =
  jest.fn<(strings: TemplateStringsArray, ...values: unknown[]) => Promise<number>>();
const devicesUpsert = jest.fn<Fn>();
const db = {
  app_active_days: { upsert: daysUpsert },
  $executeRaw: hoursExec,
  app_devices: { upsert: devicesUpsert },
} as any;

// ESM: mock before importing the recorder. rlsTransaction just hands the fake client over.
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma: {},
  rlsTransaction: (fn: (tx: unknown) => unknown) => fn(db),
}));
const { appBuildOf, dhakaDay, recordAppUse } = await import('./app-usage.recorder.js');

const DEVICE = 'abcdef0123456789abcd';
const owner = { role: 'teacher', userId: 9, schoolId: 3 };
const now = new Date('2026-12-12T20:30:00.000Z'); // 13 Dec, 02:30 in Dhaka

/** A store that answers OK to a key it has not seen, like `SET … NX`. */
const store = (): ThrottleStore & { keys: Set<string> } => {
  const keys = new Set<string>();
  return {
    keys,
    set: jest.fn(async (k: string) => (keys.has(k) ? null : (keys.add(k), 'OK'))) as any,
    del: jest.fn(async (k: string) => keys.delete(k)) as any,
  };
};
const nativeReq = (extra: Record<string, string> = {}): any => ({
  headers: {
    'x-client': 'native',
    'x-device-id': DEVICE,
    'x-device-name': 'Samsung A15',
    'x-device-os': 'Android 14',
    'x-device-type': 'mobile',
    'x-app-channel': 'production',
    'x-app-runtime': 'abc123',
    'x-app-update': 'u-1',
    ...extra,
  },
});

afterEach(() => jest.resetAllMocks());

describe('dhakaDay', () => {
  it('uses UTC+6', () => {
    expect(dhakaDay(now)).toBe('2026-12-13');
    expect(dhakaDay(new Date('2026-12-12T17:59:00.000Z'))).toBe('2026-12-12');
  });
});

describe('appBuildOf', () => {
  it('reads the build headers and drops malformed ones', () => {
    expect(appBuildOf(nativeReq())).toEqual({
      channel: 'production',
      runtime: 'abc123',
      updateId: 'u-1',
    });
    expect(appBuildOf(nativeReq({ 'x-app-runtime': 'a b<script>' })).runtime).toBeNull();
    expect(appBuildOf({ headers: {} } as any)).toEqual({
      channel: null,
      runtime: null,
      updateId: null,
    });
  });
});

describe('recordAppUse', () => {
  it('native: writes the day once and the device with its build', async () => {
    const s = store();
    await recordAppUse(db, s, nativeReq(), owner, now);
    expect(daysUpsert).toHaveBeenCalledWith({
      where: {
        day_user_role_user_id_client: {
          day: new Date('2026-12-13T00:00:00.000Z'),
          user_role: 'teacher',
          user_id: 9,
          client: 'native',
        },
      },
      create: expect.objectContaining({ school_id: 3, client: 'native' }),
      update: {},
    });
    const arg = devicesUpsert.mock.calls[0]![0];
    expect(arg.where).toEqual({
      device_id_user_role_user_id: { device_id: DEVICE, user_role: 'teacher', user_id: 9 },
    });
    expect(arg.create).toMatchObject({
      school_id: 3,
      first_seen_at: now,
      runtime: 'abc123',
      channel: 'production',
      update_id: 'u-1',
      device: { name: 'Samsung A15', os: 'Android 14', type: 'mobile' },
    });
    expect(arg.update).not.toHaveProperty('first_seen_at');

    await recordAppUse(db, s, nativeReq(), owner, now);
    expect(daysUpsert).toHaveBeenCalledTimes(1);
    expect(devicesUpsert).toHaveBeenCalledTimes(1);
  });

  it('marks the Dhaka minute once per person and minute, and the next minute again', async () => {
    const s = store();
    await recordAppUse(db, s, nativeReq(), owner, now);
    await recordAppUse(db, s, nativeReq(), owner, now);
    expect(hoursExec).toHaveBeenCalledTimes(1);
    // 20:30 UTC is 02:30 in Dhaka: hour 2, minute 30
    const [, at, hour, role, userId, client, schoolId, bit] = hoursExec.mock.calls[0]!;
    expect([hour, role, userId, client, schoolId]).toEqual([2, 'teacher', 9, 'native', 3]);
    expect(at).toEqual(new Date('2026-12-13T00:00:00.000Z'));
    expect(bit).toBe(1n << 30n);
    await recordAppUse(db, s, nativeReq(), owner, new Date(now.getTime() + 60 * 1000));
    expect(hoursExec).toHaveBeenCalledTimes(2);
    expect(hoursExec.mock.calls[1]![7]).toBe(1n << 31n);
  });

  it('a failed minute write leaves no key behind, so the next request retries', async () => {
    const s = store();
    hoursExec.mockRejectedValueOnce(new Error('db down'));
    await expect(recordAppUse(db, s, nativeReq(), owner, now)).rejects.toThrow('db down');
    await recordAppUse(db, s, nativeReq(), owner, now);
    expect(hoursExec).toHaveBeenCalledTimes(2);
  });

  it('a new build writes the device again within the hour', async () => {
    const s = store();
    await recordAppUse(db, s, nativeReq(), owner, now);
    await recordAppUse(db, s, nativeReq({ 'x-app-update': 'u-2' }), owner, now);
    expect(devicesUpsert).toHaveBeenCalledTimes(2);
  });

  it('web: counts the day, never a device', async () => {
    await recordAppUse(db, store(), { headers: { 'x-device-id': DEVICE } } as any, owner, now);
    expect(daysUpsert.mock.calls[0]![0].create.client).toBe('web');
    expect(devicesUpsert).not.toHaveBeenCalled();
  });

  it('native without a build keeps the recorded build', async () => {
    const r = nativeReq();
    delete r.headers['x-app-runtime'];
    delete r.headers['x-app-update'];
    await recordAppUse(db, store(), r, owner, now);
    const arg = devicesUpsert.mock.calls[0]![0];
    expect(arg.update).not.toHaveProperty('runtime');
    expect(arg.update).not.toHaveProperty('update_id');
  });

  it('ignores a malformed device id', async () => {
    await recordAppUse(db, store(), nativeReq({ 'x-device-id': 'short' }), owner, now);
    expect(devicesUpsert).not.toHaveBeenCalled();
  });
});
