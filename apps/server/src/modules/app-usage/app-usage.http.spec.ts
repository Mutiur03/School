import { describeHttp, run, setupWorld, teardownWorld } from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';

const S = 'super' as const;
const PATH = '/api/platform/app-usage';

describeHttp('app-usage (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await teardownWorld(w);
  });

  test('super admin on the super-admin host only', async () => {
    await run(w, [
      { method: 'get', path: PATH, host: S, expect: 401 },
      { method: 'get', path: PATH, as: 'adminA', expect: 403 },
      { method: 'get', path: PATH, as: 'adminA', host: S, expect: 403 },
      { method: 'get', path: PATH, as: 'superAdmin', expect: 401 },
      { method: 'get', path: `${PATH}/phones`, as: 'teacherA', expect: 403 },
    ]);
  });

  test('validation', async () => {
    await run(w, [
      { method: 'get', path: `${PATH}/phones?status=old`, as: 'superAdmin', host: S, expect: 400 },
    ]);
  });

  test('summary and phone list', async () => {
    await run(w, [
      {
        method: 'get',
        path: PATH,
        as: 'superAdmin',
        host: S,
        expect: 200,
        check: (b: any) => {
          expect(b.data.days).toHaveLength(28);
          expect(b.data.totals).toEqual(expect.objectContaining({ phones: expect.any(Number) }));
        },
      },
      {
        method: 'get',
        path: `${PATH}/phones?status=cantOpen`,
        as: 'superAdmin',
        host: S,
        expect: 200,
      },
    ]);
  });
});
