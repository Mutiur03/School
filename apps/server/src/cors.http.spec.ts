import { afterAll, beforeAll, expect, it } from '@jest/globals';
import request from 'supertest';
import { closeApp, createApp } from './bootstrap.js';

let app: Awaited<ReturnType<typeof createApp>>;
beforeAll(async () => {
  app = await createApp();
});
afterAll(() => closeApp());

it('refuses an unknown origin with 403, not a server error', async () => {
  const res = await request(app).get('/api/app/config').set('Origin', 'https://stranger.example');
  expect(res.status).toBe(403);
  expect(res.body).toMatchObject({ success: false, message: 'CORS blocked for this origin' });
  expect(res.headers['access-control-allow-origin']).toBeUndefined();
});

it('refuses the preflight of an unknown origin the same way', async () => {
  const res = await request(app)
    .options('/api/app/config')
    .set('Origin', 'https://stranger.example')
    .set('Access-Control-Request-Method', 'GET');
  expect(res.status).toBe(403);
});

it.each(['http://localhost:3000', 'https://demo-dashboard.mutiurrahman.com'])(
  'still answers %s',
  async (origin) => {
    const res = await request(app).get('/api/app/config').set('Origin', origin);
    expect(res.status).not.toBe(403);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
  },
);
