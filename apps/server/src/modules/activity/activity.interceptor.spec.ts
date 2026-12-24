import { jest } from '@jest/globals';
import { UnauthorizedException, type CallHandler, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { defer, firstValueFrom, lastValueFrom, of as emit, throwError } from 'rxjs';
import type { PrismaClient } from '@/generated/prisma/client.js';
import type { ActivitySpec } from '../../common/activity/activity.decorator.js';
import { noteActivity } from '../../common/activity/activity-notes.js';
import { LOGIN_FAILED } from '../auth/password-check.js';
import { ActivityInterceptor } from './activity.interceptor.js';
import type { ActivityRecorder } from './activity.recorder.js';

const base: ActivitySpec = { area: 'students', action: 'deleted', title: 'Deleted a student' };

const setup = (spec: ActivitySpec | undefined, req: object = {}) => {
  const jobs: Promise<void>[] = [];
  const recorder = {
    later: jest.fn((job: () => Promise<void>) => void jobs.push(job())),
    write: jest.fn(async () => undefined),
    failedSignIn: jest.fn(async () => undefined),
  };
  const ctx = {
    getType: () => 'http',
    getHandler: () => () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({
        schoolId: 7,
        params: { id: '4' },
        body: {},
        user: { id: 3, role: 'admin', username: 'office' },
        ...req,
      }),
    }),
  } as unknown as ExecutionContext;
  const interceptor = new ActivityInterceptor(
    { get: () => spec } as unknown as Reflector,
    recorder as unknown as ActivityRecorder,
    {} as PrismaClient,
  );
  const run = (next: CallHandler) => interceptor.intercept(ctx, next);
  return { run, recorder, done: () => Promise.all(jobs) };
};
const entry = (r: { write: jest.Mock<any> }): any => r.write.mock.calls[0]?.[1];

describe('ActivityInterceptor', () => {
  it('leaves a handler without the mark alone', async () => {
    const { run, recorder } = setup(undefined);
    expect(await firstValueFrom(await run({ handle: () => emit('x') }))).toBe('x');
    expect(recorder.later).not.toHaveBeenCalled();
  });

  it('reads the target before the handler and records after it', async () => {
    const order: string[] = [];
    const { run, recorder, done } = setup({
      ...base,
      target: async () => {
        order.push('target');
        return 'Tania · Class Six B';
      },
    });
    const out = await run({
      handle: () =>
        defer(() => {
          order.push('handler');
          return emit({ ok: 1 });
        }),
    });
    expect(await lastValueFrom(out)).toEqual({ ok: 1 });
    await done();
    expect(order).toEqual(['target', 'handler']);
    expect(entry(recorder)).toEqual({
      schoolId: 7,
      actor: { role: 'admin', id: 3, name: 'office' },
      area: 'students',
      action: 'deleted',
      title: 'Deleted a student',
      detail: 'Tania · Class Six B',
      changes: undefined,
    });
  });

  it('a target that cannot be read does not stop the save', async () => {
    const { run, recorder, done } = setup({
      ...base,
      target: async () => {
        throw new Error('db down');
      },
    });
    expect(await lastValueFrom(await run({ handle: () => emit('saved') }))).toBe('saved');
    await done();
    expect(entry(recorder).detail).toBeNull();
  });

  it('records nothing when the handler fails', async () => {
    const { run, recorder } = setup(base);
    const out = await run({ handle: () => throwError(() => new Error('no')) });
    await expect(lastValueFrom(out)).rejects.toThrow('no');
    expect(recorder.later).not.toHaveBeenCalled();
  });

  it('records nothing when `when` says nothing happened', async () => {
    const { run, recorder, done } = setup({ ...base, when: ({ result }) => result.count > 0 });
    await lastValueFrom(await run({ handle: () => emit({ count: 0 }) }));
    await done();
    expect(recorder.write).not.toHaveBeenCalled();
  });

  it('takes what a service notes, per request', async () => {
    const { run, recorder, done } = setup(base);
    await lastValueFrom(
      await run({
        handle: () =>
          defer(async () => {
            await Promise.resolve();
            noteActivity({ detail: 'from the service', changes: { more: 2 } });
          }),
      }),
    );
    await done();
    expect(entry(recorder)).toMatchObject({ detail: 'from the service', changes: { more: 2 } });
  });

  it('reads the values before and after, and keeps what differs', async () => {
    let saved = '25%';
    const { run, recorder, done } = setup({
      ...base,
      values: async () => [{ label: 'Waiver', value: saved }],
    });
    await lastValueFrom(
      await run({
        handle: () =>
          defer(() => {
            saved = '50%';
            return emit(null);
          }),
      }),
    );
    await done();
    expect(entry(recorder).changes).toEqual({
      changed: [{ label: 'Waiver', before: '25%', after: '50%' }],
    });
  });

  it('old values that cannot be read stop neither the save nor the entry', async () => {
    const { run, recorder, done } = setup({
      ...base,
      values: async () => {
        throw new Error('db down');
      },
    });
    expect(await lastValueFrom(await run({ handle: () => emit('saved') }))).toBe('saved');
    await done();
    expect(entry(recorder).changes).toBeUndefined();
    expect(recorder.write).toHaveBeenCalled();
  });

  it('platform routes name the school themselves; a public form has no person', async () => {
    const { run, recorder, done } = setup(
      { ...base, school: ({ params }) => Number(params.id) },
      { schoolId: undefined, user: undefined },
    );
    await lastValueFrom(await run({ handle: () => emit(null) }));
    await done();
    expect(entry(recorder)).toMatchObject({
      schoolId: 4,
      actor: { role: 'public', id: null, name: null },
    });
  });

  describe('sign-ins', () => {
    const login: ActivitySpec = {
      area: 'sign_in',
      action: 'signed_in',
      title: 'Signed in',
      login: 'teacher',
    };

    it('takes the person from the response, and keeps the address', async () => {
      const { run, recorder, done } = setup(login, { user: undefined });
      const user = { id: 9, role: 'teacher', name: 'Kamrul' };
      await lastValueFrom(await run({ handle: () => emit({ accessToken: 'secret', user }) }));
      await done();
      expect(entry(recorder).actor).toEqual({ role: 'teacher', id: 9, name: 'Kamrul' });
      expect(recorder.write.mock.calls[0]).toEqual([
        expect.anything(),
        expect.anything(),
        { withIp: true },
      ]);
      expect(JSON.stringify(entry(recorder))).not.toContain('secret');
    });

    it('records a wrong password, not another refusal', async () => {
      const { run, recorder } = setup(login, { body: { email: 'a@b.test', password: 'p' } });
      const fail = async (error: Error) =>
        lastValueFrom(await run({ handle: () => throwError(() => error) })).catch(() => undefined);
      await fail(new UnauthorizedException('Unauthorized'));
      expect(recorder.failedSignIn).not.toHaveBeenCalled();
      await fail(new UnauthorizedException(LOGIN_FAILED));
      expect(recorder.failedSignIn).toHaveBeenCalledWith(expect.anything(), 'teacher', 7, {
        email: 'a@b.test',
        password: 'p',
      });
    });
  });
});
