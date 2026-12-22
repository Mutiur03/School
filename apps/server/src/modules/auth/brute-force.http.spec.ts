import { redis } from '../../config/redis.js';
import {
  call,
  clearRedis,
  describeHttp,
  setupWorld,
  teardownWorld,
} from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';
import { FIXTURE_PASSWORD } from '../../test/two-schools.fixture.js';

describeHttp('brute-force limits (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
  });
  beforeEach(() => clearRedis(['rl:*', 'login_fail:*', 'login_ok:*', 'teacher_reset*']));
  afterAll(async () => {
    await clearRedis(['rl:*', 'login_fail:*', 'login_ok:*', 'teacher_reset*']);
    await teardownWorld(w);
  });

  const login = async (username: string, password: string, host: 'a' | 'b' = 'a') =>
    (await call(w, 'none', 'post', '/api/auth/admin/sessions', host).send({ username, password }))
      .status;

  test('an account is limited after 10 failed logins, even with the right password', async () => {
    const { username } = w.fx.a.admin;
    for (let i = 0; i < 10; i++) expect(await login(username, 'wrong')).toBe(401);
    expect(await login(username, 'wrong')).toBe(429);
    expect(await login(username, FIXTURE_PASSWORD)).toBe(429);
    // Another school's admin with other credentials is not affected.
    expect(await login(w.fx.b.admin.username, FIXTURE_PASSWORD, 'b')).toBe(200);
  });

  test('a successful login clears the failures from that address', async () => {
    const { username } = w.fx.a.admin;
    for (let i = 0; i < 9; i++) expect(await login(username, 'wrong')).toBe(401);
    expect(await login(username, FIXTURE_PASSWORD)).toBe(200);
    for (let i = 0; i < 9; i++) expect(await login(username, 'wrong')).toBe(401);
  });

  test('parallel guesses cannot outrun the limit', async () => {
    const all = await Promise.all(
      Array.from({ length: 20 }, () => login('someone-unknown', 'wrong')),
    );
    expect(all.filter((s) => s === 401)).toHaveLength(10);
    expect(all.filter((s) => s === 429)).toHaveLength(10);
  });

  test('5 wrong reset codes stop this address, and a new code buys no more tries', async () => {
    const email = 'brute@example.test';
    const check = async (code: string) => {
      const body = { email, code };
      return (
        await call(w, 'none', 'post', '/api/auth/teacher/password-reset/check-code').send(body)
      ).status;
    };
    // The key's shape belongs to the service; find it by asking for the one it reads.
    const keys = [`teacher_reset:${email}`, `teacher_reset:${w.fx.a.schoolId}:${email}`];
    const issue = (code: string) => Promise.all(keys.map((k) => redis.set(k, code, 'EX', 900)));

    await issue('123456');
    for (let i = 0; i < 4; i++) expect(await check('000000')).toBe(400);
    expect(await check('123456')).toBe(200); // a right code is not counted
    expect(await check('000000')).toBe(400); // fifth wrong try
    expect(await check('123456')).toBe(400);

    await issue('654321'); // the limit is per account and address, not per code
    expect(await check('654321')).toBe(400);
  });
});
