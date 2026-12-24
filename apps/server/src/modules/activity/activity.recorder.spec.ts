import { jest } from '@jest/globals';
import type { NodeRequest as Request } from '@nestjs/platform-node';
import { getRlsContext } from '@/config/rlsContextStore.js';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { ActivityRecorder, actorOf } from './activity.recorder.js';
import { isCloudflareIp } from './cloudflare-ip.js';

const req = (over: object = {}) =>
  ({
    headers: { 'x-client': 'native', 'x-device-os': 'Android 15' },
    ip: '103.4.145.2',
    ...over,
  }) as unknown as Request;

const setup = (rows: { admin?: object | null; earlier?: object | null } = {}) => {
  const contexts: unknown[] = [];
  const seen = (value: unknown) =>
    jest.fn(async (_args: any) => {
      contexts.push(getRlsContext());
      return value;
    });
  const db = {
    activity_logs: {
      create: seen({ id: 1 }),
      update: seen({ id: 1 }),
      findFirst: seen(rows.earlier ?? null),
    },
    admin: { findFirst: seen(rows.admin ?? null) },
  };
  return { db, contexts, recorder: new ActivityRecorder(db as unknown as PrismaClient) };
};
const entry = {
  schoolId: 7,
  actor: { role: 'admin' as const, id: 3, name: 'office' },
  area: 'fees',
  action: 'added',
  title: 'Collected fees',
};

describe('ActivityRecorder', () => {
  it('writes in the school of the entry, without the address', async () => {
    const { db, contexts, recorder } = setup();
    await recorder.write(req(), { ...entry, detail: 'x'.repeat(400) });
    const { data } = db.activity_logs.create.mock.calls[0]![0];
    expect(data).toMatchObject({ school_id: 7, actor_id: 3, client: 'native', ip: null });
    expect(data.detail).toHaveLength(300);
    expect(contexts[0]).toMatchObject({ schoolId: 7, isSuperAdmin: false });
  });

  it('keeps the address of a sign-in, but never one of Cloudflare', async () => {
    const { db, recorder } = setup();
    await recorder.write(req(), entry, { withIp: true });
    await recorder.write(req({ ip: '2a06:98c0:3600::103' }), entry, { withIp: true });
    const ips = db.activity_logs.create.mock.calls.map(([a]) => a.data.ip);
    expect(ips).toEqual(['103.4.145.2', null]);
  });

  it('a failed write is logged, never thrown, and flush waits for the rest', async () => {
    const { recorder } = setup();
    let done = false;
    recorder.later(async () => {
      throw new Error('db down');
    });
    recorder.later(async () => {
      await new Promise((r) => setTimeout(r, 5));
      done = true;
    });
    await recorder.flush();
    expect(done).toBe(true);
  });

  it('a wrong password: the login, never the password or its owner', async () => {
    const { db, recorder } = setup({ admin: { username: 'office.lmhs' } });
    await recorder.failedSignIn(req(), 'admin', 7, {
      username: 'office.lmhs',
      password: 'S3cret!',
    });
    const { data } = db.activity_logs.create.mock.calls[0]![0];
    expect(data).toMatchObject({
      actor_role: 'unknown',
      actor_id: null,
      detail: 'Admin login office.lmhs',
      ip: '103.4.145.2',
    });
    expect(JSON.stringify(data)).not.toContain('S3cret!');
  });

  it('a login that does not exist is not kept as typed', async () => {
    const { db, recorder } = setup();
    await recorder.failedSignIn(req(), 'admin', 7, { username: 'MyPassword1', password: 'x' });
    const { data } = db.activity_logs.create.mock.calls[0]![0];
    expect(data.detail).toBe('Admin login that doesn’t exist');
    expect(JSON.stringify(data)).not.toContain('MyPassword1');
  });

  it('counts a repeated try on the earlier entry', async () => {
    const first = new Date('2026-12-24T06:44:00Z');
    const { db, recorder } = setup({
      admin: { username: 'office' },
      earlier: { id: 5, first_at: null, created_at: first },
    });
    await recorder.failedSignIn(req(), 'admin', 7, { username: 'office' });
    expect(db.activity_logs.create).not.toHaveBeenCalled();
    expect(db.activity_logs.findFirst.mock.calls[0]![0].where).toMatchObject({
      school_id: 7,
      action: 'failed',
      ip: '103.4.145.2',
    });
    expect(db.activity_logs.update.mock.calls[0]![0]).toMatchObject({
      where: { id: 5 },
      data: { tries: { increment: 1 }, first_at: first },
    });
  });

  it('names people by role', () => {
    expect(actorOf(undefined)).toEqual({ role: 'public', id: null, name: null });
    expect(actorOf({ id: 1, role: 'super_admin', email: 'a@b.test' }).name).toBe('a@b.test');
    expect(actorOf({ id: 1, role: 'admin', username: 'office' }).name).toBe('office');
  });
});

it('knows Cloudflare addresses', () => {
  expect(isCloudflareIp('172.68.1.1')).toBe(true);
  expect(isCloudflareIp('2a06:98c0:3600::103')).toBe(true);
  expect(isCloudflareIp('103.4.145.2')).toBe(false);
  expect(isCloudflareIp('2400:c600::1')).toBe(false);
});
