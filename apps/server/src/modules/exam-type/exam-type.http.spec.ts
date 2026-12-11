import { prisma } from '../../config/prisma.js';
import { asSuperAdmin } from '../../test/http-test.js';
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

describeHttp('exam types (http)', () => {
  let w: World;
  const tag = `http-${Date.now()}`;
  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await asSuperAdmin(() =>
      prisma.exam_types.deleteMany({ where: { name: { startsWith: tag } } }),
    );
    await teardownWorld(w);
  });

  const S = 'super' as const;
  const body = (name: string) => ({ name: `${tag} ${name}`, sort_order: 3 });

  test('roles: tenant list is admin only; the catalog is super admin on the super host', async () => {
    await run(w, [
      ...denied('get', '/api/exam-types'),
      { method: 'get', path: '/api/platform/exam-types', host: S, expect: 401 },
      { method: 'get', path: '/api/platform/exam-types', as: 'adminA', expect: 403 },
      { method: 'get', path: '/api/platform/exam-types', as: 'teacherA', expect: 403 },
      {
        method: 'post',
        path: '/api/platform/exam-types',
        as: 'adminA',
        body: body('x'),
        expect: 403,
      },
      {
        method: 'put',
        path: '/api/platform/exam-types/1',
        as: 'adminA',
        body: body('x'),
        expect: 403,
      },
      { method: 'delete', path: '/api/platform/exam-types/1', as: 'adminA', expect: 403 },
      {
        method: 'put',
        path: '/api/platform/schools/1/exam-types',
        as: 'adminA',
        body: {},
        expect: 403,
      },
    ]);
  });

  test('validation and unknown ids', async () => {
    const sa = { as: 'superAdmin', host: S } as const;
    await run(w, [
      { method: 'post', path: '/api/platform/exam-types', ...sa, body: {}, expect: 400 },
      {
        method: 'post',
        path: '/api/platform/exam-types',
        ...sa,
        body: { name: 'x', sort_order: -1 },
        expect: 400,
      },
      { method: 'put', path: '/api/platform/exam-types/abc', ...sa, body: body('x'), expect: 400 },
      {
        method: 'put',
        path: `/api/platform/exam-types/${MISSING_ID}`,
        ...sa,
        body: body('x'),
        expect: 404,
      },
      { method: 'delete', path: `/api/platform/exam-types/${MISSING_ID}`, ...sa, expect: 404 },
      { method: 'put', path: '/api/platform/schools/1/exam-types', ...sa, body: {}, expect: 400 },
      {
        method: 'put',
        path: `/api/platform/schools/${MISSING_ID}/exam-types`,
        ...sa,
        body: { exam_type_ids: [] },
        expect: 404,
      },
      {
        method: 'put',
        path: (c) => `/api/platform/schools/${c.schoolA}/exam-types`,
        ...sa,
        body: { exam_type_ids: [MISSING_ID] },
        expect: 400,
      },
    ]);
  });

  test('lifecycle: create, duplicate, update, assign to one school only, delete', async () => {
    const sa = { as: 'superAdmin', host: S } as const;
    await run(w, [
      {
        method: 'post',
        path: '/api/platform/exam-types',
        ...sa,
        body: body('Mid'),
        expect: 201,
        save: (b, c) => (c.type = b.data.id),
        check: (b) => expect(b.data).toMatchObject({ name: `${tag} Mid`, sort_order: 3 }),
      },
      { method: 'post', path: '/api/platform/exam-types', ...sa, body: body('Mid'), expect: 400 },
      {
        method: 'get',
        path: '/api/platform/exam-types',
        ...sa,
        expect: 200,
        check: (b, c) =>
          expect(find(b.data, (o) => o.id === c.type)).toMatchObject({
            school_ids: [],
            exam_count: 0,
          }),
      },
      // nothing assigned yet
      {
        method: 'get',
        path: '/api/exam-types',
        as: 'adminA',
        expect: 200,
        check: (b, c) => expect(find(b.data, (o) => o.id === c.type)).toBeUndefined(),
      },
      {
        method: 'put',
        path: (c) => `/api/platform/schools/${c.schoolA}/exam-types`,
        ...sa,
        body: (c: any) => ({ exam_type_ids: [c.type, c.type] }),
        expect: 200,
        check: (b, c) => expect(b.data).toEqual({ school_id: c.schoolA, exam_type_ids: [c.type] }),
      },
      {
        method: 'get',
        path: '/api/exam-types',
        as: 'adminA',
        expect: 200,
        check: (b, c) =>
          expect(find(b.data, (o) => o.id === c.type)).toMatchObject({ is_year_end: false }),
      },
      // school B was never assigned
      {
        method: 'get',
        path: '/api/exam-types',
        as: 'adminB',
        host: 'b',
        expect: 200,
        check: (b, c) => expect(find(b.data, (o) => o.id === c.type)).toBeUndefined(),
      },
      {
        method: 'put',
        path: (c) => `/api/platform/exam-types/${c.type}`,
        ...sa,
        body: { ...body('Mid'), name: `${tag} Mid 2`, is_year_end: true },
        expect: 200,
        check: (b) => {
          expect(b.data).toMatchObject({ name: `${tag} Mid 2`, is_year_end: true });
          expect(b.data.cascade).toEqual({ updated: 0, skipped_frozen: 0, skipped_overlap: 0 });
        },
      },
      { method: 'delete', path: (c) => `/api/platform/exam-types/${c.type}`, ...sa, expect: 200 },
      { method: 'delete', path: (c) => `/api/platform/exam-types/${c.type}`, ...sa, expect: 404 },
    ]);
  });
});
