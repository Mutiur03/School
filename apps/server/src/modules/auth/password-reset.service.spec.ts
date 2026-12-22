import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

/** The Redis commands the service uses, on a Map (no TTLs: each test starts empty). */
const store = new Map<string, string>();
const add = (k: string, by: number) => {
  const v = Number(store.get(k) ?? 0) + by;
  store.set(k, String(v));
  return v;
};
const multi = () => {
  const ops: Array<() => unknown> = [];
  const chain: any = {
    incr: (k: string) => (ops.push(() => add(k, 1)), chain),
    decr: (k: string) => (ops.push(() => add(k, -1)), chain),
    expire: () => (ops.push(() => 1), chain),
    exec: async () => ops.map((op) => [null, op()]),
  };
  return chain;
};
const redis = {
  multi,
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: string) => store.set(k, v),
  del: async (...ks: string[]) => ks.forEach((k) => store.delete(k)),
};
const sendEmail = jest.fn(async () => undefined);
jest.unstable_mockModule('@/config/redis.js', () => ({ redis }));
jest.unstable_mockModule('@/config/env.js', () => ({ env: { FROM_EMAIL: 'x@y.z' } }));
jest.unstable_mockModule('@/utils/email.service.js', () => ({ default: { sendEmail } }));
jest.unstable_mockModule('@/utils/sms.service.js', () => ({ SMSService: {} }));
const { PasswordResetService } = await import('./password-reset.service.js');

const EMAIL = 'teacher@example.test';
const CODE_KEY = `teacher_reset:7:${EMAIL}`;
const prisma = {
  teachers: { findFirst: jest.fn(async () => null) },
} as unknown as PrismaClient;
const known = new Set<string>();
const attempts = { isKnownAddress: async ({ ip }: { ip: string | null }) => known.has(ip ?? '') };
const svc = new PasswordResetService(prisma, attempts as any);

const request = (ip: string) => svc.requestTeacher(7, EMAIL, ip);
const check = (code: string, ip: string) => svc.checkTeacherCode(7, EMAIL, code, ip);

beforeEach(() => {
  store.clear();
  known.clear();
  store.set(CODE_KEY, '123456');
});

describe('PasswordResetService request limits', () => {
  it('one address gets 3 requests an hour and cannot use up the account for others', async () => {
    for (let i = 0; i < 3; i++) await expect(request('1.1.1.1')).resolves.toBeTruthy();
    for (let i = 0; i < 10; i++) {
      await expect(request('1.1.1.1')).rejects.toMatchObject({ status: 429 });
    }
    await expect(request('2.2.2.2')).resolves.toBeTruthy();
  });

  it('the account takes 10 requests an hour from everywhere, except from a known address', async () => {
    for (let i = 0; i < 10; i++) await request(`10.0.0.${i}`);
    await expect(request('10.0.1.1')).rejects.toMatchObject({ status: 429 });
    known.add('5.5.5.5');
    await expect(request('5.5.5.5')).resolves.toBeTruthy();
  });
});

describe('PasswordResetService wrong codes', () => {
  it('one address gets 5 wrong codes, then is refused even the right one; others are not', async () => {
    for (let i = 0; i < 5; i++) {
      await expect(check('000000', '1.1.1.1')).rejects.toMatchObject({ status: 400 });
    }
    await expect(check('123456', '1.1.1.1')).rejects.toMatchObject({ status: 400 });
    await expect(check('123456', '2.2.2.2')).resolves.toBeUndefined();
    expect(store.get(CODE_KEY)).toBe('123456'); // guesses never delete the user's code
  });

  it('a right code is not counted', async () => {
    for (let i = 0; i < 10; i++) await check('123456', '1.1.1.1');
    for (let i = 0; i < 5; i++) await check('000000', '1.1.1.1').catch(() => undefined);
    await expect(check('123456', '1.1.1.1')).rejects.toMatchObject({ status: 400 });
  });

  it('15 wrong codes an hour per account, whatever codes were issued; a known address goes on', async () => {
    for (let i = 0; i < 15; i++) {
      if (i % 5 === 0) store.set(CODE_KEY, String(200000 + i)); // a fresh code buys no guesses
      await check('000000', `10.0.0.${i}`).catch(() => undefined);
    }
    store.set(CODE_KEY, '123456');
    await expect(check('123456', '10.0.1.1')).rejects.toMatchObject({ status: 400 });
    known.add('5.5.5.5');
    await expect(check('123456', '5.5.5.5')).resolves.toBeUndefined();
  });
});
