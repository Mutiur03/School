import { afterAll, beforeAll, expect, it } from '@jest/globals';
import request from 'supertest';
import { closeApp, createApp } from '@/bootstrap.js';
import { SECURITY_HEADERS } from './security-headers.js';

let app: Awaited<ReturnType<typeof createApp>>;
beforeAll(async () => {
  app = await createApp();
});
afterAll(() => closeApp());

const expected = Object.fromEntries(
  Object.entries(SECURITY_HEADERS).map(([name, value]) => [name.toLowerCase(), value]),
);

it.each([
  ['an unknown path', '/api/does-not-exist'],
  ['a login-only path', '/api/students'],
])('sends the security headers on %s', async (_name, path) => {
  const res = await request(app).get(path);
  expect(res.status).toBeGreaterThanOrEqual(400);
  expect(res.headers).toMatchObject(expected);
});

it('sends them on a CORS preflight', async () => {
  const res = await request(app)
    .options('/api/students')
    .set('Origin', 'http://localhost:3000')
    .set('Access-Control-Request-Method', 'GET');
  expect(res.status).toBe(204);
  expect(res.headers).toMatchObject(expected);
});
