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

const S = 'super' as const;
const PLATFORM = '/api/platform/sms/topup-requests';

describeHttp('sms-topups (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await teardownWorld(w);
  });

  test('school routes: admin only; platform routes: super admin on the super-admin host only', async () => {
    await run(w, [
      ...denied('get', '/api/sms/topup-requests'),
      ...denied('post', '/api/sms/topup-requests', ['adminA'], { amount: 500 }),
      { method: 'get', path: PLATFORM, host: S, expect: 401 },
      { method: 'get', path: PLATFORM, as: 'adminA', expect: 403 },
      { method: 'get', path: PLATFORM, as: 'adminA', host: S, expect: 403 },
      { method: 'get', path: PLATFORM, as: 'superAdmin', expect: 401 },
      {
        method: 'patch',
        path: `${PLATFORM}/1`,
        as: 'adminA',
        body: { status: 'approved' },
        expect: 403,
      },
    ]);
  });

  test('validation', async () => {
    await run(w, [
      { method: 'post', path: '/api/sms/topup-requests', as: 'adminA', body: {}, expect: 400 },
      {
        method: 'post',
        path: '/api/sms/topup-requests',
        as: 'adminA',
        body: { amount: 50 },
        expect: 400,
      },
      {
        method: 'post',
        path: '/api/sms/topup-requests',
        as: 'adminA',
        body: { amount: 500, school_id: 2 },
        expect: 400,
      },
      { method: 'get', path: `${PLATFORM}?status=open`, as: 'superAdmin', host: S, expect: 400 },
      {
        method: 'patch',
        path: `${PLATFORM}/1`,
        as: 'superAdmin',
        host: S,
        body: { status: 'pending' },
        expect: 400,
      },
    ]);
  });

  test('ask, see it on the platform, approve once, balance goes up', async () => {
    await run(w, [
      // makes school A's settings row (shared account) and reads its balance
      {
        method: 'get',
        path: '/api/sms/settings',
        as: 'adminA',
        expect: 200,
        save: (b, c) => (c.before = b.data.sms_balance),
      },
      {
        method: 'post',
        path: '/api/sms/topup-requests',
        as: 'adminA',
        body: { amount: 500, note: 'Exam notices' },
        expect: 201,
        save: (b, c) => (c.req = b.data.id),
        check: (b, c) =>
          expect(b.data).toMatchObject({ amount: 500, status: 'pending', school_id: c.schoolA }),
      },
      {
        method: 'post',
        path: '/api/sms/topup-requests',
        as: 'adminA',
        body: { amount: 300 },
        expect: 409,
      },
      {
        method: 'get',
        path: '/api/sms/topup-requests',
        as: 'adminA',
        expect: 200,
        check: (b, c) => expect(find(b, (o) => o.id === c.req)).toBeDefined(),
      },
      {
        method: 'get',
        path: '/api/sms/topup-requests',
        as: 'adminB',
        host: 'b',
        expect: 200,
        check: (b, c) => expect(find(b, (o) => o.id === c.req)).toBeUndefined(),
      },
      {
        method: 'get',
        path: PLATFORM,
        as: 'superAdmin',
        host: S,
        expect: 200,
        check: (b, c) =>
          expect(find(b, (o) => o.id === c.req)).toMatchObject({
            note: 'Exam notices',
            school: expect.objectContaining({ id: c.schoolA, self_hosted: false }),
          }),
      },
      {
        method: 'patch',
        path: (c) => `${PLATFORM}/${c.req}`,
        as: 'superAdmin',
        host: S,
        body: { status: 'approved' },
        expect: 200,
        check: (b) => expect(b.data).toMatchObject({ status: 'approved' }),
      },
      {
        method: 'patch',
        path: (c) => `${PLATFORM}/${c.req}`,
        as: 'superAdmin',
        host: S,
        body: { status: 'declined' },
        expect: 409,
      },
      {
        method: 'patch',
        path: `${PLATFORM}/${MISSING_ID}`,
        as: 'superAdmin',
        host: S,
        body: { status: 'declined' },
        expect: 404,
      },
      {
        method: 'get',
        path: '/api/sms/settings',
        as: 'adminA',
        expect: 200,
        check: (b, c) => expect(b.data.sms_balance).toBe(c.before + 500),
      },
      // a new request can follow an answered one
      {
        method: 'post',
        path: '/api/sms/topup-requests',
        as: 'adminA',
        body: { amount: 100 },
        expect: 201,
        save: (b, c) => (c.req2 = b.data.id),
      },
      {
        method: 'patch',
        path: (c) => `${PLATFORM}/${c.req2}`,
        as: 'superAdmin',
        host: S,
        body: { status: 'declined', note: 'Pay first' },
        expect: 200,
      },
      {
        method: 'get',
        path: '/api/sms/settings',
        as: 'adminA',
        expect: 200,
        check: (b, c) => expect(b.data.sms_balance).toBe(c.before + 500),
      },
    ]);
  });
});
