import {
  MISSING_ID,
  denied,
  describeHttp,
  run,
  setupWorld,
  teardownWorld,
} from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';
import { FIXTURE_YEAR } from '../../test/two-schools.fixture.js';

// GET /api/school-classes (any tenant user) and the super-admin /api/platform/schools/:id/classes.
describeHttp('school classes (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await teardownWorld(w);
  });

  const sa = { as: 'superAdmin', host: 'super' } as const;
  const path = (c: any) => `/api/platform/schools/${c.schoolA}/classes`;
  const list = [
    { class: -2, sections: [] },
    { class: 6, sections: ['A', 'B'] },
    { class: 11, sections: ['Science 1'] },
  ];

  test('roles: only the super admin edits; school admins cannot', async () => {
    const ctx = { schoolA: w.fx.a.schoolId };
    await run(
      w,
      [
        ...denied('get', path),
        ...denied('put', path, [], list),
        { method: 'put', path: '/api/school-classes', as: 'adminA', body: list, expect: 404 },
      ],
      ctx,
    );
  });

  test('validation and unknown school', async () => {
    await run(
      w,
      [
        { method: 'put', path, ...sa, body: [{ class: 13, sections: [] }], expect: 400 },
        { method: 'put', path, ...sa, body: [], expect: 400 },
        {
          method: 'put',
          path: '/api/platform/schools/abc/classes',
          ...sa,
          body: list,
          expect: 400,
        },
        {
          method: 'get',
          path: `/api/platform/schools/${MISSING_ID}/classes`,
          ...sa,
          expect: 200,
          check: (b) => expect(b.data).toEqual([]),
        },
      ],
      { schoolA: w.fx.a.schoolId },
    );
  });

  test('lifecycle: super admin sets the list → school sees it → school B untouched', async () => {
    await run(
      w,
      [
        {
          method: 'put',
          path,
          ...sa,
          body: list,
          expect: 200,
          check: (b) => expect(b.data.map((c: any) => c.class)).toEqual([-2, 6, 11]),
        },
        {
          method: 'get',
          path: '/api/school-classes',
          as: 'teacherA',
          expect: 200,
          check: (b) =>
            expect(b.data).toEqual(
              expect.arrayContaining([
                expect.objectContaining({ class: 11, sections: ['Science 1'] }),
              ]),
            ),
        },
        {
          method: 'get',
          path: '/api/school',
          expect: 200,
          check: (b) => expect(b.data.classes.map((c: any) => c.class)).toEqual([-2, 6, 11]),
        },
        {
          method: 'get',
          path: '/api/school-classes',
          as: 'adminB',
          host: 'b',
          expect: 200,
          check: (b) => expect(b.data.map((c: any) => c.class)).not.toContain(11),
        },
        {
          method: 'get',
          path,
          ...sa,
          expect: 200,
          check: (b) => {
            expect(b.data).toHaveLength(3);
            // the fixture student is in class 6 A (counted when the fixture year is this year)
            const six = b.data.find((c: any) => c.class === 6);
            if (FIXTURE_YEAR === new Date().getFullYear())
              expect(six.students.A).toBeGreaterThan(0);
            else expect(six.students).toEqual({});
          },
        },
      ],
      { schoolA: w.fx.a.schoolId },
    );
  });
});
