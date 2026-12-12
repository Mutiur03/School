import {
  MISSING_ID,
  denied,
  describeHttp,
  find,
  run,
  setupWorld,
  teardownWorld,
} from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';

describeHttp('sms-sends (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await teardownWorld(w);
  });

  test('admin only', async () => {
    await run(w, [
      ...denied('get', '/api/sms/sends'),
      ...denied('get', `/api/sms/sends/${MISSING_ID}`),
      ...denied('post', `/api/sms/sends/${MISSING_ID}/retries`),
    ]);
  });

  test('validation', async () => {
    await run(w, [
      { method: 'get', path: '/api/sms/sends?category=password_reset', as: 'adminA', expect: 400 },
      { method: 'get', path: '/api/sms/sends?status=sent', as: 'adminA', expect: 400 },
      { method: 'get', path: '/api/sms/sends?limit=1000', as: 'adminA', expect: 400 },
      { method: 'get', path: '/api/sms/sends?school_id=1', as: 'adminA', expect: 400 },
      { method: 'get', path: '/api/sms/sends/abc', as: 'adminA', expect: 400 },
    ]);
  });

  test('a test text becomes a send of its own school; other schools cannot read or retry it', async () => {
    await run(w, [
      {
        method: 'post',
        path: '/api/sms/test-messages',
        as: 'adminA',
        body: { phoneNumber: '01700000002', message: 'send row me' },
        expect: 201,
      },
      {
        method: 'get',
        path: '/api/sms/sends?category=test',
        as: 'adminA',
        expect: 200,
        save: (b, c) => (c.send = find(b, (o) => o.message === 'send row me')?.id),
        check: (b) => {
          const row = find(b, (o) => o.message === 'send row me');
          expect(row).toMatchObject({
            category: 'test',
            title: 'Test text',
            sent_by_role: 'admin',
          });
          expect(row.counts.total).toBe(1);
          expect(b.data).toMatchObject({ page: 1, limit: 20 });
        },
      },
      {
        method: 'get',
        path: '/api/sms/sends?category=all&status=all',
        as: 'adminB',
        host: 'b',
        expect: 200,
        check: (b) => expect(find(b, (o) => o.message === 'send row me')).toBeUndefined(),
      },
      {
        method: 'get',
        path: (c) => `/api/sms/sends/${c.send}`,
        as: 'adminA',
        expect: 200,
        check: (b) =>
          expect(b.data.logs).toEqual([
            expect.objectContaining({ phone_number: '01700000002', message: 'send row me' }),
          ]),
      },
      {
        method: 'get',
        path: (c) => `/api/sms/sends/${c.send}`,
        as: 'adminB',
        host: 'b',
        expect: 404,
      },
      {
        method: 'post',
        path: (c) => `/api/sms/sends/${c.send}/retries`,
        as: 'adminB',
        host: 'b',
        expect: 404,
      },
      { method: 'get', path: `/api/sms/sends/${MISSING_ID}`, as: 'adminA', expect: 404 },
    ]);
  });

  test('daily usage comes split by kind', async () => {
    await run(w, [
      {
        method: 'get',
        path: '/api/sms/usage?days=7',
        as: 'adminA',
        expect: 200,
        check: (b) =>
          expect(b.data.stats[0]).toEqual(
            expect.objectContaining({
              date: expect.any(String),
              count: expect.any(Number),
              attendance: expect.any(Number),
              notices: expect.any(Number),
              other: expect.any(Number),
            }),
          ),
      },
    ]);
  });
});
