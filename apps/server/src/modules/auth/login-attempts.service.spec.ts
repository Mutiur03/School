import { jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import type Redis from 'ioredis';
import { LoginAttemptsService, MAX_PER_ACCOUNT, MAX_PER_IP } from './login-attempts.service.js';

/** The MULTI commands the service uses, on a Map. */
const fakeRedis = () => {
  const n = new Map<string, number>();
  const add = (k: string, by: number) => (n.set(k, (n.get(k) ?? 0) + by), n.get(k)!);
  const exists = (k: string) => (n.has(k) ? 1 : 0);
  const multi = () => {
    const ops: Array<() => unknown> = [];
    const chain: any = {
      incr: (k: string) => (ops.push(() => add(k, 1)), chain),
      decr: (k: string) => (ops.push(() => add(k, -1)), chain),
      del: (k: string) => (ops.push(() => n.delete(k)), chain),
      set: (k: string) => (ops.push(() => n.set(k, 1)), chain),
      exists: (k: string) => (ops.push(() => exists(k)), chain),
      expire: () => (ops.push(() => 1), chain),
      exec: async () => ops.map((op) => [null, op()]),
    };
    return chain;
  };
  return { multi, exists: async (k: string) => exists(k) } as unknown as Redis;
};
const refused = async () => {
  throw new UnauthorizedException('Invalid credentials');
};
const target = { role: 'admin', schoolId: 7, account: 'root', ip: '1.1.1.1' } as const;

describe('LoginAttemptsService', () => {
  it('guessing from one address does not lock the account for another', async () => {
    const svc = new LoginAttemptsService(fakeRedis());
    for (let i = 0; i < MAX_PER_IP; i++) await svc.run(target, refused).catch(() => undefined);
    await expect(svc.run(target, refused)).rejects.toMatchObject({ status: 429 });
    await expect(svc.run({ ...target, ip: '2.2.2.2' }, async () => 'in')).resolves.toBe('in');
  });

  it('guessing from many addresses is stopped per account and per school', async () => {
    const svc = new LoginAttemptsService(fakeRedis());
    for (let i = 0; i < MAX_PER_ACCOUNT; i++) {
      await svc.run({ ...target, ip: `10.0.0.${i}` }, refused).catch(() => undefined);
    }
    const login = jest.fn(async () => 'in');
    await expect(svc.run({ ...target, ip: '9.9.9.9' }, login)).rejects.toMatchObject({
      status: 429,
    });
    expect(login).not.toHaveBeenCalled();
    await expect(svc.run({ ...target, schoolId: 8 }, login)).resolves.toBe('in');
  });

  it('guessing from many addresses does not lock out an address the user logged in from', async () => {
    const svc = new LoginAttemptsService(fakeRedis());
    const home = { ...target, ip: '5.5.5.5' };
    await svc.run(home, async () => 'in');
    expect(await svc.isKnownAddress(home)).toBe(true);
    for (let i = 0; i < MAX_PER_ACCOUNT; i++) {
      await svc.run({ ...target, ip: `10.0.0.${i}` }, refused).catch(() => undefined);
    }
    await expect(svc.run(home, async () => 'in')).resolves.toBe('in');
    // A known address still has its own limit.
    for (let i = 0; i < MAX_PER_IP; i++) await svc.run(home, refused).catch(() => undefined);
    await expect(svc.run(home, async () => 'in')).rejects.toMatchObject({ status: 429 });
  });

  it('only a successful login makes an address known', async () => {
    const svc = new LoginAttemptsService(fakeRedis());
    await svc.run(target, refused).catch(() => undefined);
    expect(await svc.isKnownAddress(target)).toBe(false);
    expect(await svc.isKnownAddress({ ...target, ip: null })).toBe(false);
  });

  it('a server error is not counted as a failed login', async () => {
    const svc = new LoginAttemptsService(fakeRedis());
    const broken = async () => {
      throw new Error('db down');
    };
    for (let i = 0; i < MAX_PER_IP + 5; i++) {
      await expect(svc.run(target, broken)).rejects.toThrow('db down');
    }
  });

  it('Redis trouble never blocks a login', async () => {
    const svc = new LoginAttemptsService({
      multi: () => {
        throw new Error('down');
      },
    } as unknown as Redis);
    (svc as any).log = { error: () => undefined };
    await expect(svc.run(target, async () => 'in')).resolves.toBe('in');
  });
});
