import {
  call,
  clearRedis,
  describeHttp,
  setupWorld,
  teardownWorld,
} from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';
import { prisma } from '../../config/prisma.js';
import { asSuperAdmin } from '../../test/http-test.js';

// An existing account and a missing one must be indistinguishable on login and password reset.
describeHttp('login and reset answers do not reveal accounts (http)', () => {
  let w: World;
  const LOGIN_ID = '606060';
  const EMAIL = 'enum-teacher@example.test';
  const clean = () => clearRedis(['student_reset*', 'teacher_reset*']);

  beforeAll(async () => {
    w = await setupWorld();
    await clean();
    await asSuperAdmin(async () => {
      const school_id = w.fx.a.schoolId;
      // No phone number: this used to answer with its own 400.
      await prisma.students.create({
        data: { login_id: BigInt(LOGIN_ID), name: 'Enum', batch: '2026', password: 'x', school_id },
      });
      await prisma.teachers.create({
        data: { name: 'Enum', email: EMAIL, phone: '01700000003', password: 'x', school_id },
      });
    });
  });
  afterAll(async () => {
    await clean();
    await teardownWorld(w);
  });

  const post = async (path: string, body: object) => {
    const r = await call(w, 'none', 'post', `/api/auth/${path}`).send(body);
    return { status: r.status, body: r.body };
  };

  test('login: wrong password and unknown account answer the same for every role', async () => {
    const password = 'Wrong-pass-1';
    for (const [path, known, unknown] of [
      ['admin/sessions', { username: w.fx.a.admin.username }, { username: 'nobody-here' }],
      ['student/sessions', { login_id: LOGIN_ID }, { login_id: '999998' }],
      ['teacher/sessions', { email: EMAIL }, { email: 'nobody@example.test' }],
    ] as const) {
      const a = await post(path, { ...known, password });
      const b = await post(path, { ...unknown, password });
      expect(a.status).toBe(401);
      expect(a.body.message).toBe('Invalid credentials');
      expect(b).toEqual(a);
    }
  });

  test('reset request: same status and message, also once the rate limit is hit', async () => {
    const teacher = 'teacher/password-reset/request';
    const known = await post(teacher, { email: EMAIL });
    expect(known.status).toBe(200);
    expect(await post(teacher, { email: 'nobody@example.test' })).toEqual(known);

    // Few enough to stay under the 15 per IP that all reset routes share.
    for (const status of [200, 200, 200, 429]) {
      const a = await post('student/password-reset/request', { login_id: LOGIN_ID });
      const b = await post('student/password-reset/request', { login_id: '999998' });
      expect(a.status).toBe(status);
      expect(b).toEqual(a);
    }
  });

  test('check-code: a wrong code answers the same with and without a code waiting', async () => {
    const a = await post('teacher/password-reset/check-code', { email: EMAIL, code: '000000' });
    const b = await post('teacher/password-reset/check-code', {
      email: 'nobody@example.test',
      code: '000000',
    });
    expect(a.status).toBe(400);
    expect(b).toEqual(a);
  });
});
