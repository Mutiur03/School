import type { Server } from 'node:http';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../../bootstrap.js';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { redis } from '../../config/redis.js';
import { asSuperAdmin } from '../../test/http-test.js';
import {
  closeAppResources,
  FIXTURE_PASSWORD,
  FIXTURE_YEAR,
  seedTwoSchools,
} from '../../test/two-schools.fixture.js';

// Native vs web token transport, rotation/reuse, token types and tenant isolation.
// Real DB as the RLS-restricted runtime role; supertest sends no Sec-Fetch-* headers (like a
// native app). Run locally: see docs/native-auth.md.
let app: Server;
let fx: Awaited<ReturnType<typeof seedTwoSchools>>;

beforeAll(async () => {
  app = await createApp();
  fx = await seedTwoSchools();
});

afterAll(async () => {
  await fx?.cleanup();
  await closeAppResources();
});

const NATIVE = { 'x-client': 'native' };
const login = (host: string, username: string, headers: Record<string, string> = {}) =>
  request(app)
    .post('/api/auth/admin/sessions')
    .set('x-tenant-host', host)
    .set(headers)
    .send({ username, password: FIXTURE_PASSWORD });
const refreshNative = (host: string, refreshToken?: string) =>
  request(app)
    .post('/api/auth/sessions/refresh')
    .set('x-tenant-host', host)
    .set(NATIVE)
    .send(refreshToken === undefined ? {} : { refreshToken });
const students = (host: string, token: string) =>
  request(app)
    .get('/api/students')
    .query({ year: FIXTURE_YEAR, page: 1, limit: 50 })
    .set('x-tenant-host', host)
    .set('authorization', `Bearer ${token}`);
const cookieOf = (res: request.Response) =>
  ([] as string[])
    .concat(res.headers['set-cookie'] ?? [])
    .find((c) => c.startsWith('refreshToken='));

const familyRows = (familyId: string) =>
  asSuperAdmin(async () => await prisma.auth_sessions.count({ where: { family_id: familyId } }));

describe('response shapes', () => {
  test('web login: access token in body, refresh token only as HttpOnly cookie', async () => {
    const res = await login(fx.a.host, fx.a.admin.username);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Object.keys(res.body.data).sort()).toEqual(['accessToken', 'user']);
    expect(cookieOf(res)).toMatch(/HttpOnly/i);
  });

  test('native login: refresh token in body, no cookie', async () => {
    const res = await login(fx.a.host, fx.a.admin.username, NATIVE);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual(['accessToken', 'refreshToken', 'user']);
    expect(cookieOf(res)).toBeUndefined();
    const access = jwt.decode(res.body.data.accessToken) as any;
    const refresh = jwt.decode(res.body.data.refreshToken) as any;
    expect(access).toMatchObject({ typ: 'access', sch: fx.a.schoolId, id: fx.a.admin.id });
    expect(refresh).toMatchObject({ typ: 'refresh', sch: fx.a.schoolId });
    expect(refresh.jti).toBeTruthy();
  });

  test.each([
    [{ 'x-client': 'native', 'sec-fetch-mode': 'cors' }],
    [{ 'x-client': 'native', 'sec-fetch-site': 'same-origin' }],
    [{ 'x-client': 'ios' }],
  ])('browser or unknown client %j → 400, nothing issued', async (headers) => {
    const res = await login(fx.a.host, fx.a.admin.username, headers);
    expect(res.status).toBe(400);
    expect(res.body.data?.refreshToken).toBeUndefined();
    expect(cookieOf(res)).toBeUndefined();
  });

  test('web refresh: rotates the cookie, body has no refresh token', async () => {
    const first = await login(fx.a.host, fx.a.admin.username);
    const cookie = cookieOf(first)!.split(';')[0];
    const res = await request(app)
      .post('/api/auth/sessions/refresh')
      .set('x-tenant-host', fx.a.host)
      .set('cookie', cookie);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual(['accessToken', 'user']);
    expect(cookieOf(res)!.split(';')[0]).not.toBe(cookie);
  });

  test('native refresh ignores cookies (body only)', async () => {
    const web = await login(fx.a.host, fx.a.admin.username);
    const res = await request(app)
      .post('/api/auth/sessions/refresh')
      .set('x-tenant-host', fx.a.host)
      .set(NATIVE)
      .set('cookie', cookieOf(web)!.split(';')[0])
      .send({});
    expect(res.status).toBe(401);
  });

  test('a web session cannot be continued in native mode', async () => {
    const web = await login(fx.a.host, fx.a.admin.username);
    const token = cookieOf(web)!.split(';')[0].slice('refreshToken='.length);
    expect((await refreshNative(fx.a.host, decodeURIComponent(token))).status).toBe(401);
  });
});

describe('token types', () => {
  test('refresh token as bearer → 401', async () => {
    const { body } = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const res = await students(fx.a.host, body.data.refreshToken);
    expect(res.status).toBe(401);
  });

  test('access token as refresh token → 401', async () => {
    const { body } = await login(fx.a.host, fx.a.admin.username, NATIVE);
    expect((await refreshNative(fx.a.host, body.data.accessToken)).status).toBe(401);
  });

  test('pre-rollout web refresh cookie is rejected', async () => {
    const legacy = jwt.sign({ id: fx.a.admin.id, role: 'admin', version: 0 }, env.JWT_SECRET, {
      expiresIn: '7d',
    });
    const res = await request(app)
      .post('/api/auth/sessions/refresh')
      .set('x-tenant-host', fx.a.host)
      .set('cookie', `refreshToken=${legacy}`);
    expect(res.status).toBe(401);
  });
});

describe('rotation and reuse', () => {
  test('each refresh rotates; reusing an old token after the grace window kills the family', async () => {
    const { body } = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const t1 = body.data.refreshToken as string;
    const r1 = await refreshNative(fx.a.host, t1);
    expect(r1.status).toBe(200);
    const t2 = r1.body.data.refreshToken as string;
    expect(t2).not.toBe(t1);
    expect(r1.body.data.accessToken).toBeTruthy();

    // Age the rotation past the 30 s grace window instead of sleeping.
    const jti1 = (jwt.decode(t1) as any).jti;
    await asSuperAdmin(
      async () =>
        await prisma.auth_sessions.updateMany({
          where: { jti: jti1 },
          data: { rotated_at: new Date(Date.now() - 60_000) },
        }),
    );
    expect((await refreshNative(fx.a.host, t1)).status).toBe(401); // reuse detected
    expect((await refreshNative(fx.a.host, t2)).status).toBe(401); // family revoked
  });

  test('reuse inside the grace window (retry/race) still works', async () => {
    const { body } = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const t1 = body.data.refreshToken as string;
    expect((await refreshNative(fx.a.host, t1)).status).toBe(200);
    expect((await refreshNative(fx.a.host, t1)).status).toBe(200);
  });

  test('native logout deletes the session', async () => {
    const { body } = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const sid = (jwt.decode(body.data.accessToken) as any).sid;
    expect(await familyRows(sid)).toBeGreaterThan(0);
    const res = await request(app)
      .delete('/api/auth/sessions')
      .set('x-tenant-host', fx.a.host)
      .set(NATIVE)
      .send({ refreshToken: body.data.refreshToken });
    expect(res.status).toBe(200);
    expect(cookieOf(res)).toBeUndefined();
    expect(await familyRows(sid)).toBe(0);
    expect((await refreshNative(fx.a.host, body.data.refreshToken)).status).toBe(401);
  });

  test('logging out one device keeps the other device signed in', async () => {
    const one = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const two = await login(fx.a.host, fx.a.admin.username, NATIVE);
    await request(app)
      .delete('/api/auth/sessions')
      .set('x-tenant-host', fx.a.host)
      .set(NATIVE)
      .send({ refreshToken: one.body.data.refreshToken })
      .expect(200);
    expect((await refreshNative(fx.a.host, one.body.data.refreshToken)).status).toBe(401);
    expect((await refreshNative(fx.a.host, two.body.data.refreshToken)).status).toBe(200);
  });
});

describe('tenant isolation (two schools, two admins)', () => {
  test('each admin sees only their own school’s students', async () => {
    const a = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const b = await login(fx.b.host, fx.b.admin.username, NATIVE);
    const ra = await students(fx.a.host, a.body.data.accessToken);
    const rb = await students(fx.b.host, b.body.data.accessToken);
    expect(ra.status).toBe(200);
    expect(rb.status).toBe(200);
    const names = (r: request.Response) => r.body.data.data.map((s: any) => s.name);
    expect(names(ra)).toEqual([fx.a.student.name]);
    expect(names(rb)).toEqual([fx.b.student.name]);
  });

  test('school A access token against school B host → rejected', async () => {
    const a = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const res = await students(fx.b.host, a.body.data.accessToken);
    expect([401, 403]).toContain(res.status);
    expect(res.body.success).toBe(false);
    expect(JSON.stringify(res.body)).not.toContain(fx.b.student.name);
  });

  test('school A refresh token against school B host → 401', async () => {
    const a = await login(fx.a.host, fx.a.admin.username, NATIVE);
    expect((await refreshNative(fx.b.host, a.body.data.refreshToken)).status).toBe(401);
  });

  test('school A admin cannot log in through school B host', async () => {
    const res = await login(fx.b.host, fx.a.admin.username, NATIVE);
    expect(res.status).toBe(401);
  });

  test('a client-sent school id is ignored (tenant comes from the host)', async () => {
    const a = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const res = await students(fx.a.host, a.body.data.accessToken).query({
      school_id: fx.b.schoolId,
    });
    // The query DTO whitelist rejects unknown keys (400); either way B's data is never returned.
    expect([200, 400]).toContain(res.status);
    expect(JSON.stringify(res.body)).not.toContain(fx.b.student.name);
    if (res.status === 200) {
      expect(res.body.data.data.map((s: any) => s.name)).toEqual([fx.a.student.name]);
    }
  });
});

describe('session list and revoke', () => {
  const DEVICE = {
    ...NATIVE,
    'x-device-id': 'device-0123456789abcdef',
    'x-device-name': 'Pixel 8',
  };
  const list = (host: string, token: string) =>
    request(app)
      .get('/api/auth/sessions')
      .set('x-tenant-host', host)
      .set('authorization', `Bearer ${token}`);
  const del = (path: string, host: string, token: string) =>
    request(app)
      .delete(`/api/auth/sessions/${path}`)
      .set('x-tenant-host', host)
      .set('authorization', `Bearer ${token}`);

  test('access token carries sid; list shows device info and flags the current session', async () => {
    const res = await login(fx.a.host, fx.a.admin.username, DEVICE);
    const { sid } = jwt.decode(res.body.data.accessToken) as any;
    expect(sid).toBeTruthy();

    const out = await list(fx.a.host, res.body.data.accessToken);
    expect(out.status).toBe(200);
    const mine = out.body.data.find((s: any) => s.id === sid);
    expect(mine).toMatchObject({
      current: true,
      client: 'native',
      device: expect.objectContaining({ name: 'Pixel 8' }),
    });
    expect(Object.keys(mine).sort()).toEqual([
      'client',
      'created_at',
      'current',
      'device',
      'id',
      'ip',
      'last_used_at',
      'location',
    ]);
    expect(out.body.data.filter((s: any) => s.current)).toHaveLength(1);
  });

  test('refresh keeps one entry per session (rotation does not add rows to the list)', async () => {
    const a = await login(fx.a.host, fx.a.admin.username, DEVICE);
    const before = (await list(fx.a.host, a.body.data.accessToken)).body.data.length;
    const r = await refreshNative(fx.a.host, a.body.data.refreshToken);
    const after = await list(fx.a.host, r.body.data.accessToken);
    expect(after.body.data).toHaveLength(before);
    expect((jwt.decode(r.body.data.accessToken) as any).sid).toBe(
      (jwt.decode(a.body.data.accessToken) as any).sid,
    );
  });

  test('revoke another session: its rows are deleted and it can no longer refresh', async () => {
    const a = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const b = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const bSid = (jwt.decode(b.body.data.accessToken) as any).sid;
    expect((await del(bSid, fx.a.host, a.body.data.accessToken)).status).toBe(200);
    expect(await familyRows(bSid)).toBe(0);
    expect((await refreshNative(fx.a.host, b.body.data.refreshToken)).status).toBe(401);
    expect((await refreshNative(fx.a.host, a.body.data.refreshToken)).status).toBe(200);
  });

  test('revoke others keeps only the current session', async () => {
    const a = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const b = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const bSid = (jwt.decode(b.body.data.accessToken) as any).sid;
    expect((await del('others', fx.a.host, a.body.data.accessToken)).status).toBe(200);
    expect(await familyRows(bSid)).toBe(0);
    const out = await list(fx.a.host, a.body.data.accessToken);
    expect(out.body.data).toHaveLength(1);
    expect(out.body.data[0].current).toBe(true);
    expect((await refreshNative(fx.a.host, b.body.data.refreshToken)).status).toBe(401);
  });

  test('cannot revoke the current session (400)', async () => {
    const a = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const sid = (jwt.decode(a.body.data.accessToken) as any).sid;
    expect((await del(sid, fx.a.host, a.body.data.accessToken)).status).toBe(400);
    expect((await refreshNative(fx.a.host, a.body.data.refreshToken)).status).toBe(200);
  });

  test('non-uuid id → 400, unknown uuid → 404', async () => {
    const a = await login(fx.a.host, fx.a.admin.username, NATIVE);
    expect((await del('nope', fx.a.host, a.body.data.accessToken)).status).toBe(400);
    expect(
      (await del('00000000-0000-4000-8000-000000000000', fx.a.host, a.body.data.accessToken))
        .status,
    ).toBe(404);
  });

  test('cross-tenant: school B admin cannot see or revoke school A sessions (404)', async () => {
    const a = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const b = await login(fx.b.host, fx.b.admin.username, NATIVE);
    const aSid = (jwt.decode(a.body.data.accessToken) as any).sid;
    expect(JSON.stringify((await list(fx.b.host, b.body.data.accessToken)).body)).not.toContain(
      aSid,
    );
    expect((await del(aSid, fx.b.host, b.body.data.accessToken)).status).toBe(404);
    expect((await refreshNative(fx.a.host, a.body.data.refreshToken)).status).toBe(200);
  });

  test('unauthenticated → 401; legacy DELETE /auth/sessions (logout) still works', async () => {
    expect(
      (await request(app).get('/api/auth/sessions').set('x-tenant-host', fx.a.host)).status,
    ).toBe(401);
    const a = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const res = await request(app)
      .delete('/api/auth/sessions')
      .set('x-tenant-host', fx.a.host)
      .set(NATIVE)
      .send({ refreshToken: a.body.data.refreshToken });
    expect(res.status).toBe(200);
  });
});

describe('last-used touch (guard, throttled once a minute per session)', () => {
  const DAY_AGO = () => new Date(Date.now() - 60 * 60 * 1000);
  const sidOf = (res: request.Response) => (jwt.decode(res.body.data.accessToken) as any).sid;
  const tipOf = (sid: string) =>
    asSuperAdmin(
      async () =>
        await prisma.auth_sessions.findFirstOrThrow({
          where: { family_id: sid, replaced_by: null },
        }),
    );
  const backdate = (sid: string) =>
    asSuperAdmin(
      async () =>
        await prisma.auth_sessions.updateMany({
          where: { family_id: sid },
          data: { last_used_at: DAY_AGO() },
        }),
    );
  const call = (token: string) =>
    request(app)
      .get('/api/auth/sessions')
      .set('x-tenant-host', fx.a.host)
      .set('authorization', `Bearer ${token}`);
  const settle = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms));
  // The touch is fire-and-forget after the response, so poll instead of asserting immediately.
  const until = async (check: () => Promise<boolean>, ms = 3000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await check()) return true;
      await settle(50);
    }
    return false;
  };

  test('an authenticated request bumps last_used_at', async () => {
    const res = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const sid = sidOf(res);
    await redis.del(`sess_touch:${sid}`);
    await backdate(sid);
    const old = (await tipOf(sid)).last_used_at.getTime();

    expect((await call(res.body.data.accessToken)).status).toBe(200);
    expect(
      await until(async () => (await tipOf(sid)).last_used_at.getTime() > old + 30 * 60_000),
    ).toBe(true);
  });

  test('a second request inside the minute does not touch again', async () => {
    const res = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const sid = sidOf(res);
    await redis.del(`sess_touch:${sid}`);
    await backdate(sid);
    await call(res.body.data.accessToken);
    expect(
      await until(async () => (await tipOf(sid)).last_used_at.getTime() > Date.now() - 60_000),
    ).toBe(true);

    await backdate(sid);
    const old = (await tipOf(sid)).last_used_at.getTime();
    await call(res.body.data.accessToken);
    await settle(); // give a (wrongly) un-throttled touch time to land
    expect((await tipOf(sid)).last_used_at.getTime()).toBe(old);
    expect(await redis.ttl(`sess_touch:${sid}`)).toBeGreaterThan(0);
  });

  test('once the throttle key expires the next request touches again', async () => {
    const res = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const sid = sidOf(res);
    await redis.del(`sess_touch:${sid}`);
    await call(res.body.data.accessToken);
    await until(async () => (await redis.exists(`sess_touch:${sid}`)) === 1);

    await redis.del(`sess_touch:${sid}`); // stands in for the 60s expiry
    await backdate(sid);
    const old = (await tipOf(sid)).last_used_at.getTime();
    await call(res.body.data.accessToken);
    expect(
      await until(async () => (await tipOf(sid)).last_used_at.getTime() > old + 30 * 60_000),
    ).toBe(true);
  });

  test('a deleted session is not recreated by a touch', async () => {
    const res = await login(fx.a.host, fx.a.admin.username, NATIVE);
    const sid = sidOf(res);
    await redis.del(`sess_touch:${sid}`);
    await asSuperAdmin(
      async () => await prisma.auth_sessions.deleteMany({ where: { family_id: sid } }),
    );
    await call(res.body.data.accessToken);
    await settle();
    expect(await familyRows(sid)).toBe(0);
  });
});
