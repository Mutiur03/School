import { prisma } from '../../config/prisma.js';
import { redis } from '../../config/redis.js';
import { asSuperAdmin } from '../../test/http-test.js';
import {
  call,
  clearRedis,
  describeHttp,
  run,
  setupWorld,
  teardownWorld,
} from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';

// Password reset across two schools that share a student login id.
// The code is read from Redis, like the SMS / email would show it.
const LOGIN_ID = '707070';
const EMAIL = 'reset-teacher@example.test';
const RESET = '/api/auth';

describeHttp('password reset (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
    await clearRedis(['student_reset*', 'teacher_reset*']);
    await asSuperAdmin(async () => {
      for (const { schoolId } of [w.fx.a, w.fx.b]) {
        await prisma.students.create({
          data: {
            login_id: BigInt(LOGIN_ID),
            name: 'Same Login',
            batch: '2026',
            father_phone: '01700000001',
            school_id: schoolId,
          },
        });
      }
      // Teacher emails are unique across schools, so this one exists in school A only.
      await prisma.teachers.create({
        data: {
          name: 'Reset Teacher',
          email: EMAIL,
          phone: '01700000002',
          password: 'x',
          school_id: w.fx.a.schoolId,
        },
      });
    });
  });
  afterAll(async () => {
    await clearRedis(['student_reset*', 'teacher_reset*']);
    await teardownWorld(w);
  });

  /** Store a code the way `request` does, without sending an SMS or email. */
  const issue = async (key: string, userId: number, code: string) => {
    await redis.set(key, code, 'EX', 900);
    await redis.set(`${key}:user`, String(userId), 'EX', 900);
  };
  const userIn = (model: 'students' | 'teachers', schoolId: number): Promise<{ id: number }> =>
    asSuperAdmin(async () =>
      (prisma[model] as any).findFirst({
        where: {
          school_id: schoolId,
          ...(model === 'students' ? { login_id: BigInt(LOGIN_ID) } : { email: EMAIL }),
        },
      }),
    );

  test.each([
    ['student', 'students', { login_id: LOGIN_ID }],
    ['teacher', 'teachers', { email: EMAIL }],
  ] as const)(
    '%s: a code from school A fails on check-code and verify in school B',
    async (role, model, who) => {
      const id = role === 'student' ? LOGIN_ID : EMAIL;
      const inA = await userIn(model, w.fx.a.schoolId);
      await issue(`${role}_reset:${w.fx.a.schoolId}:${id}`, inA.id, '123456');

      const check = `${RESET}/${role}/password-reset/check-code`;
      const verify = `${RESET}/${role}/password-reset/verify`;
      const passwords = { newPassword: 'Changed-pass-1', confirmPassword: 'Changed-pass-1' };
      await run(w, [
        { method: 'post', path: check, host: 'b', body: { ...who, code: '123456' }, expect: 400 },
        {
          method: 'post',
          path: verify,
          host: 'b',
          body: { ...who, code: '123456', ...passwords },
          expect: 400,
        },
        { method: 'post', path: check, body: { ...who, code: '123456' }, expect: 200 },
        {
          method: 'post',
          path: verify,
          body: { ...who, code: '123456', ...passwords },
          expect: 200,
        },
        // single use
        { method: 'post', path: check, body: { ...who, code: '123456' }, expect: 400 },
      ]);
    },
  );

  test('a code issued to another user of the same school is refused on verify', async () => {
    const key = `teacher_reset:${w.fx.a.schoolId}:${EMAIL}`;
    await issue(key, 1, '654321');
    await run(w, [
      {
        method: 'post',
        path: `${RESET}/teacher/password-reset/verify`,
        body: {
          email: EMAIL,
          code: '654321',
          newPassword: 'Changed-pass-2',
          confirmPassword: 'Changed-pass-2',
        },
        expect: 400,
      },
    ]);
  });

  test('student: a code requested in school A is stored for that school only', async () => {
    await clearRedis(['student_reset*']);
    const post = (path: string) => `${RESET}/student/password-reset/${path}`;
    // The fixture school has no SMS account, so only the stored code matters here.
    await call(w, 'none', 'post', post('request')).send({ login_id: LOGIN_ID });
    // The code is stored after the response (sending is not awaited), so wait for it.
    const codeKeys = async () =>
      (await redis.keys('student_reset:*')).filter((k) => !k.endsWith(':user'));
    let keys = await codeKeys();
    for (let i = 0; i < 50 && !keys.length; i++) {
      await new Promise((r) => setTimeout(r, 100));
      keys = await codeKeys();
    }
    expect(keys).toHaveLength(1);

    const body = { login_id: LOGIN_ID, code: await redis.get(keys[0]) };
    await run(w, [
      { method: 'post', path: post('check-code'), host: 'b', body, expect: 400 },
      { method: 'post', path: post('check-code'), body, expect: 200 },
    ]);
    expect(await redis.get(`student_reset_rate:${w.fx.a.schoolId}:${LOGIN_ID}`)).toBe('1');
  });
});
