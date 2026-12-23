import { closeApp } from '../../bootstrap.js';
import type { Server } from 'node:http';
import jwt from 'jsonwebtoken';
import { createApp } from '../../bootstrap.js';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { redis } from '../../config/redis.js';
import { runWithRlsContext } from '../../config/rlsContextStore.js';

// HTTP contract for /api/promotions + /api/graduations. Never calls POST results/promote/graduate on
// a year with data: those rewrite real enrollments (YEAR below is empty).
let server: Server;
let base = '';
let host = '';
let token = '';
const YEAR = 2099; // no data → pass-rules writes are isolated and removed in afterAll
let schoolId = 0;

beforeAll(async () => {
  const app = await createApp();
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as any).port}`;

  const admin = await runWithRlsContext(
    { isSuperAdmin: true },
    async () =>
      await prisma.admin.findFirst({ where: { role: 'admin' }, include: { school: true } }),
  );
  if (!admin?.school?.subdomain) throw new Error('need a seeded admin with a school subdomain');
  host = `${admin.school.subdomain}.localhost`;
  schoolId = admin.school.id;
  token = jwt.sign({ id: admin.id, role: 'admin' }, env.JWT_SECRET);
});

afterAll(async () => {
  await runWithRlsContext(
    { isSuperAdmin: true },
    async () =>
      await prisma.promotion_pass_rules.deleteMany({ where: { school_id: schoolId, year: YEAR } }),
  );
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await closeApp();
  await prisma.$disconnect();
  redis.disconnect();
});

const call = async (
  method: string,
  path: string,
  opts: { auth?: boolean; body?: unknown } = {},
) => {
  const res = await fetch(base + path, {
    method,
    headers: {
      'x-tenant-host': host,
      'content-type': 'application/json',
      ...(opts.auth ? { authorization: `Bearer ${token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return { status: res.status, body: (await res.json()) as any };
};

test.each([
  ['GET', `/api/promotions/${YEAR}/results`],
  ['GET', `/api/promotions/${YEAR}/stats`],
  ['POST', `/api/promotions/${YEAR}/results`],
  ['GET', `/api/promotions/${YEAR}/pass-rules`],
  ['PUT', `/api/promotions/${YEAR}/pass-rules`],
  ['GET', `/api/promotions/${YEAR}/plan`],
  ['POST', `/api/promotions/${YEAR}`],
  ['GET', `/api/graduations/${YEAR}/plan`],
  ['POST', `/api/graduations/${YEAR}`],
  ['POST', `/api/graduations/${YEAR}/retained`],
  ['PATCH', `/api/promotions/${YEAR}/results/1`],
  ['GET', `/api/promotions/${YEAR}/results/1/placement?status=Passed`],
  ['DELETE', `/api/promotions/${YEAR}/results/1/override`],
  ['GET', `/api/promotions/${YEAR}/corrections/plan`],
  ['POST', `/api/promotions/${YEAR}/corrections`],
  ['GET', `/api/promotions/${YEAR}/final-result`],
])('%s %s without token → 401', async (method, path) => {
  const { status, body } = await call(method, path, { body: method === 'GET' ? undefined : {} });
  expect(status).toBe(401);
  expect(body.success).toBe(false);
});

test('GET /promotions/abc/stats → 400 invalid year', async () => {
  const { status, body } = await call('GET', '/api/promotions/abc/stats', { auth: true });
  expect(status).toBe(400);
  expect(body.message).toBe('Validation failed (numeric string is expected)');
});

test('GET /promotions/abc/final-result → 400 invalid year', async () => {
  const { status, body } = await call('GET', '/api/promotions/abc/final-result', { auth: true });
  expect(status).toBe(400);
  expect(body.message).toBe('Validation failed (numeric string is expected)');
});

test('GET final-result (empty year) → 200 PDF attachment', async () => {
  const res = await fetch(`${base}/api/promotions/${YEAR}/final-result`, {
    headers: { 'x-tenant-host': host, authorization: `Bearer ${token}` },
  });
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('application/pdf');
  expect(res.headers.get('content-disposition')).toContain(`final-result_${YEAR}.pdf`);
  const pdf = Buffer.from(await res.arrayBuffer());
  expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
});

test('GET final-result?classes=6,8 → 200, file named by class', async () => {
  const res = await fetch(`${base}/api/promotions/${YEAR}/final-result?classes=6,8`, {
    headers: { 'x-tenant-host': host, authorization: `Bearer ${token}` },
  });
  expect(res.status).toBe(200);
  expect(res.headers.get('content-disposition')).toContain(`final-result_${YEAR}_class-6-8.pdf`);
});

test('GET final-result?columns= → 200 for a valid list, 400 otherwise', async () => {
  const get = (columns: string) =>
    fetch(`${base}/api/promotions/${YEAR}/final-result?columns=${encodeURIComponent(columns)}`, {
      headers: { 'x-tenant-host': host, authorization: `Bearer ${token}` },
    }).then((res) => res.status);
  expect(await get('[{"key":"name","title":"নাম"},{"key":"rank"}]')).toBe(200);
  expect(await get('name')).toBe(400);
  expect(await get('[]')).toBe(400);
  expect(await get('[{"key":"name"},{"key":"name"}]')).toBe(400);
  expect(await get('[{"key":"password"}]')).toBe(400);
  expect(await get(`[{"key":"name","title":"${'x'.repeat(31)}"}]`)).toBe(400);
});

test('GET final-result?sort= → 200 for roll, 400 otherwise', async () => {
  const get = (sort: string) =>
    fetch(`${base}/api/promotions/${YEAR}/final-result?sort=${sort}`, {
      headers: { 'x-tenant-host': host, authorization: `Bearer ${token}` },
    }).then((res) => res.status);
  expect(await get('roll')).toBe(200);
  expect(await get('name')).toBe(400);
});

test('GET final-result?classes=x → 400', async () => {
  const { status } = await call('GET', `/api/promotions/${YEAR}/final-result?classes=x`, {
    auth: true,
  });
  expect(status).toBe(400);
});

test.each([
  [{}, 'rules must be an array'],
  [{ rules: [{ class: 13, max_failed: 0 }] }, 'Invalid class'],
  [{ rules: [{ class: 6, max_failed: 99 }] }, 'max_failed must not be greater than 15'],
  [{ rules: [], school_id: 2 }, 'property school_id should not exist'],
])('PUT pass-rules %j → 400', async (payload, message) => {
  const { status, body } = await call('PUT', `/api/promotions/${YEAR}/pass-rules`, {
    auth: true,
    body: payload,
  });
  expect(status).toBe(400);
  expect(body.message).toContain(message);
});

test.each([
  [{}, 'status must be one of the following values'],
  [{ status: 'Promoted' }, 'status must be one of the following values'],
])('PATCH result %j → 400', async (payload, message) => {
  const { status, body } = await call('PATCH', `/api/promotions/${YEAR}/results/1`, {
    auth: true,
    body: payload,
  });
  expect(status).toBe(400);
  expect(body.message).toContain(message);
});

test('PATCH unknown enrollment → 404', async () => {
  const { status, body } = await call('PATCH', `/api/promotions/${YEAR}/results/2147483647`, {
    auth: true,
    body: { status: 'Passed' },
  });
  expect(status).toBe(404);
  expect(body.success).toBe(false);
});

test('PATCH a real enrollment under the wrong year → 404, row untouched', async () => {
  const enrollment = await runWithRlsContext(
    { isSuperAdmin: true },
    async () =>
      await prisma.student_enrollments.findFirst({
        where: { school_id: schoolId, year: { not: YEAR } },
      }),
  );
  if (!enrollment) throw new Error('need a seeded enrollment');
  const { status } = await call('PATCH', `/api/promotions/${YEAR}/results/${enrollment.id}`, {
    auth: true,
    body: { status: enrollment.status === 'Failed' ? 'Passed' : 'Failed' },
  });
  expect(status).toBe(404);
  const after = await runWithRlsContext(
    { isSuperAdmin: true },
    async () => await prisma.student_enrollments.findUnique({ where: { id: enrollment.id } }),
  );
  expect(after?.status).toBe(enrollment.status);
});

test('empty year: results, stats and plans are empty', async () => {
  const results = await call('GET', `/api/promotions/${YEAR}/results`, { auth: true });
  expect(results.status).toBe(200);
  expect(results.body.data).toMatchObject({ results: [], missingYearEnd: [], missingPrevious: [] });

  const stats = await call('GET', `/api/promotions/${YEAR}/stats`, { auth: true });
  expect(stats.status).toBe(200);
  expect(stats.body.data).toMatchObject({
    year: YEAR,
    newYear: YEAR + 1,
    promoted: false,
    result_classes: [],
  });

  const preview = await call('GET', `/api/promotions/${YEAR}/plan`, { auth: true });
  expect(preview.status).toBe(200);
  expect(preview.body.data.students).toEqual([]);

  const graduation = await call('GET', `/api/graduations/${YEAR}/plan`, { auth: true });
  expect(graduation.status).toBe(200);
  expect(graduation.body.data.students).toEqual([]);
});

// Empty YEAR: generating writes no rows, so these POSTs are safe.
test('POST results?classes=10 on an empty year → 200, nothing written', async () => {
  const { status, body } = await call('POST', `/api/promotions/${YEAR}/results?classes=10`, {
    auth: true,
  });
  expect(status).toBe(201);
  expect(body.data).toMatchObject({ updated: 0, passed: 0, failed: 0 });
});

test('POST results?classes=x → 400', async () => {
  const { status } = await call('POST', `/api/promotions/${YEAR}/results?classes=x`, {
    auth: true,
  });
  expect(status).toBe(400);
});

test('pass rules: read defaults → save → read back', async () => {
  const before = await call('GET', `/api/promotions/${YEAR}/pass-rules`, { auth: true });
  expect(before.status).toBe(200);
  expect(before.body.data).toHaveLength(5);

  const saved = await call('PUT', `/api/promotions/${YEAR}/pass-rules`, {
    auth: true,
    body: { rules: [{ class: 9, max_failed: 2 }] },
  });
  expect(saved.status).toBe(200);
  expect(saved.body.data).toContainEqual({ class: 9, max_failed: 2 });
  expect(saved.body.data).toContainEqual({ class: 6, max_failed: 0 });

  const after = await call('GET', `/api/promotions/${YEAR}/pass-rules`, { auth: true });
  expect(after.body.data).toEqual(saved.body.data);
});
