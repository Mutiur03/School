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

describeHttp('subjects (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await teardownWorld(w); // subjects cascade with their school
  });

  const subject = (over = {}) => ({
    name: 'Bangla',
    class: 6,
    full_mark: 100,
    pass_mark: 33,
    year: 2030,
    subject_type: 'single',
    assessment_type: 'exam',
    ...over,
  });

  test('roles: read admin + teacher, write admin only, own school only', async () => {
    await run(w, [
      ...denied('get', '/api/subjects', ['adminA', 'teacherA']),
      ...denied('post', '/api/subjects', ['adminA'], { subjects: [subject()] }),
      ...denied('post', '/api/subjects/clones', ['adminA'], { fromYear: 2029, toYear: 2030 }),
      ...denied('patch', '/api/subjects/1', ['adminA'], subject()),
      ...denied('delete', '/api/subjects/1'),
    ]);
  });

  test('validation', async () => {
    await run(w, [
      { method: 'post', path: '/api/subjects', as: 'adminA', body: {}, expect: 400 },
      { method: 'post', path: '/api/subjects', as: 'adminA', body: { subjects: [] }, expect: 400 },
      {
        method: 'post',
        path: '/api/subjects',
        as: 'adminA',
        body: { subjects: [subject({ subject_type: 'paper' })] },
        expect: 400,
      },
      {
        method: 'post',
        path: '/api/subjects',
        as: 'adminA',
        body: { subjects: [subject(), subject()] },
        expect: 400,
      },
      {
        method: 'post',
        path: '/api/subjects/clones',
        as: 'adminA',
        body: { fromYear: 2029 },
        expect: 400,
      },
      { method: 'patch', path: '/api/subjects/abc', as: 'adminA', body: subject(), expect: 400 },
      { method: 'patch', path: '/api/subjects/1', as: 'adminA', body: {}, expect: 400 },
      { method: 'delete', path: '/api/subjects/abc', as: 'adminA', expect: 400 },
    ]);
  });

  test('lifecycle: add, group papers under a main, update, clone, isolation, delete', async () => {
    await run(w, [
      {
        method: 'post',
        path: '/api/subjects',
        as: 'adminA',
        body: { subjects: [subject(), subject({ name: 'English 1st', subject_group: 'English' })] },
        expect: 201,
      },
      // already there
      {
        method: 'post',
        path: '/api/subjects',
        as: 'adminA',
        body: { subjects: [subject()] },
        expect: 400,
      },
      {
        method: 'get',
        path: '/api/subjects',
        as: 'teacherA',
        expect: 200,
        save: (b, c) => {
          c.bangla = find(b.data, (o) => o.name === 'Bangla').id;
          c.main = find(b.data, (o) => o.name === 'English').id;
        },
        check: (b, c) => {
          expect(find(b.data, (o) => o.id === c.main)).toMatchObject({
            subject_type: 'main',
            full_mark: 100,
            pass_mark: 33,
          });
          expect(find(b.data, (o) => o.name === 'English 1st')).toMatchObject({
            subject_type: 'paper',
            parent_id: c.main,
          });
        },
      },
      {
        method: 'get',
        path: '/api/subjects',
        as: 'adminB',
        host: 'b',
        expect: 200,
        check: (b, c) => expect(find(b.data, (o) => o.id === c.bangla)).toBeUndefined(),
      },
      // school B cannot touch or parent under school A's rows
      {
        method: 'patch',
        path: (c) => `/api/subjects/${c.bangla}`,
        as: 'adminB',
        host: 'b',
        body: subject({ name: 'Hacked' }),
        expect: 404,
      },
      {
        method: 'delete',
        path: (c) => `/api/subjects/${c.bangla}`,
        as: 'adminB',
        host: 'b',
        expect: 404,
      },
      {
        method: 'post',
        path: '/api/subjects',
        as: 'adminB',
        host: 'b',
        body: (c: any) => ({
          subjects: [subject({ name: 'Paper', subject_type: 'paper', parent_id: c.main })],
        }),
        expect: 400,
      },
      {
        method: 'patch',
        path: (c) => `/api/subjects/${c.bangla}`,
        as: 'adminA',
        body: subject({ name: 'Bangla 1', full_mark: 50, pass_mark: 17 }),
        expect: 200,
        check: (b) =>
          expect(b.data).toMatchObject({ name: 'Bangla 1', full_mark: 50, pass_mark: 17 }),
      },
      {
        method: 'patch',
        path: `/api/subjects/${MISSING_ID}`,
        as: 'adminA',
        body: subject(),
        expect: 404,
      },
      {
        method: 'post',
        path: '/api/subjects/clones',
        as: 'adminA',
        body: { fromYear: 2030, toYear: 2031 },
        expect: 201,
        check: (b, c) => expect(Object.keys(b.data)).toContain(String(c.main)),
      },
      // target year now taken; nothing to clone from an empty year
      {
        method: 'post',
        path: '/api/subjects/clones',
        as: 'adminA',
        body: { fromYear: 2030, toYear: 2031 },
        expect: 400,
      },
      {
        method: 'post',
        path: '/api/subjects/clones',
        as: 'adminA',
        body: { fromYear: 2040, toYear: 2041 },
        expect: 400,
      },
      { method: 'delete', path: (c) => `/api/subjects/${c.bangla}`, as: 'adminA', expect: 200 },
      { method: 'delete', path: (c) => `/api/subjects/${c.bangla}`, as: 'adminA', expect: 404 },
    ]);
  });
});
