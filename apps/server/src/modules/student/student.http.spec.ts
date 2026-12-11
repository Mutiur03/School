import {
  MISSING_ID,
  call,
  denied,
  describeHttp,
  find,
  run,
  setupWorld,
  teardownWorld,
} from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';
import { FIXTURE_YEAR } from '../../test/two-schools.fixture.js';

describeHttp('student (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await teardownWorld(w);
  });

  const person = {
    name: 'Karim Uddin',
    father_name: 'Abdul Uddin',
    mother_name: 'Amina Begum',
    father_phone: '01711111111',
    dob: '2014-05-06',
    religion: 'Islam',
    class: 6,
    roll: 21,
    section: 'A',
    year: FIXTURE_YEAR,
  };
  const Y = `year=${FIXTURE_YEAR}`;

  test('roles', async () => {
    await run(w, [
      ...denied('get', `/api/students?${Y}`, ['adminA', 'teacherA']),
      ...denied('get', `/api/students/attendance-overview?${Y}`, ['adminA', 'teacherA']),
      ...denied('get', '/api/students/alumni'),
      ...denied('get', `/api/students/me?${Y}`, ['studentA']),
      ...denied('get', `/api/students/me/attendance?${Y}`, ['studentA']),
      ...denied('get', `/api/students/1/attendance?${Y}`, ['adminA', 'teacherA']),
      ...denied('post', '/api/students', ['adminA'], { students: [person] }),
      ...denied('patch', '/api/students/1', ['adminA'], { available: false }),
      ...denied('delete', '/api/students/1'),
      ...denied('delete', '/api/students', ['adminA'], { studentIds: [1] }),
      ...denied('post', '/api/students/password-rotations', ['adminA'], { studentIds: [1] }),
      ...denied('put', '/api/students/me/password', ['studentA'], {
        currentPassword: 'a',
        newPassword: 'long-enough',
      }),
      ...denied('post', '/api/students/1/testimonials'),
      ...denied('patch', '/api/enrollments/1', ['adminA'], { roll: 2 }),
      ...denied('get', '/api/students/1/image/upload-url?filename=p.jpg&contentType=image/jpeg'),
      ...denied('put', '/api/students/1/image', ['adminA'], { key: 'k' }),
      ...denied('delete', '/api/students/1/image'),
    ]);
  });

  test('validation', async () => {
    await run(w, [
      { method: 'get', path: '/api/students', as: 'adminA', expect: 400 },
      { method: 'get', path: `/api/students?${Y}&sort=bogus`, as: 'adminA', expect: 400 },
      { method: 'get', path: '/api/students/abc/attendance?year=2026', as: 'adminA', expect: 400 },
      { method: 'post', path: '/api/students', as: 'adminA', body: { students: [] }, expect: 400 },
      { method: 'patch', path: '/api/students/1', as: 'adminA', body: {}, expect: 400 },
      {
        method: 'patch',
        path: '/api/students/abc',
        as: 'adminA',
        body: { available: true },
        expect: 400,
      },
      {
        method: 'delete',
        path: '/api/students',
        as: 'adminA',
        body: { studentIds: [] },
        expect: 400,
      },
      { method: 'patch', path: '/api/enrollments/1', as: 'adminA', body: {}, expect: 400 },
      { method: 'put', path: '/api/students/1/image', as: 'adminA', body: {}, expect: 400 },
      { method: 'get', path: '/api/students/1/image/upload-url', as: 'adminA', expect: 400 },
      {
        method: 'put',
        path: '/api/students/me/password',
        as: 'studentA',
        body: { currentPassword: 'x', newPassword: 'short' },
        expect: 400,
      },
    ]);
  });

  test('student role: own profile and attendance', async () => {
    await run(w, [
      {
        method: 'get',
        path: `/api/students/me?${Y}`,
        as: 'studentA',
        expect: 200,
        check: (b) => expect(b.data.id).toBe(w.fx.a.student.id),
      },
      {
        method: 'get',
        path: `/api/students/me/attendance?${Y}`,
        as: 'studentA',
        expect: 200,
        check: (b) => expect(b.data.stats.total).toBe(0),
      },
    ]);
  });

  test('lifecycle: admit, list, update, TC, photo, rotate, certificate, delete; school isolated', async () => {
    const { bodies } = await run(w, [
      {
        method: 'post',
        path: '/api/students',
        as: 'adminA',
        body: { students: [person] },
        expect: 201,
        binary: true,
      },
      {
        method: 'get',
        path: `/api/students?${Y}&page=1&limit=50&search=Karim`,
        as: 'adminA',
        expect: 200,
        save: (b, c) => {
          const row = find(b, (o) => o.name === person.name);
          c.id = row?.id;
          c.enr = row?.enrollment_id;
        },
        check: (b) => {
          expect(b.data.meta.filtered).toBe(1);
          expect(b.data.data[0]).not.toHaveProperty('password');
        },
      },
      {
        method: 'get',
        path: `/api/students?${Y}&page=1&limit=50&search=Karim`,
        as: 'adminB',
        host: 'b',
        expect: 200,
        check: (b) => expect(b.data.meta.filtered).toBe(0),
      },
      {
        method: 'patch',
        path: (c) => `/api/students/${c.id}`,
        as: 'adminB',
        host: 'b',
        body: { available: false },
        expect: 404,
      },
      {
        method: 'delete',
        path: (c) => `/api/students/${c.id}`,
        as: 'adminB',
        host: 'b',
        expect: 404,
      },
      {
        method: 'patch',
        path: (c) => `/api/enrollments/${c.enr}`,
        as: 'adminB',
        host: 'b',
        body: { roll: 5 },
        expect: 404,
      },
      {
        method: 'patch',
        path: (c) => `/api/students/${c.id}`,
        as: 'adminA',
        body: { father_name: 'Abdul Karim' },
        expect: 200,
        check: (b) => expect(b.data.father_name).toBe('Abdul Karim'),
      },
      {
        method: 'patch',
        path: (c) => `/api/enrollments/${c.enr}`,
        as: 'adminA',
        body: { roll: 22 },
        expect: 200,
      },
      {
        method: 'patch',
        path: (c) => `/api/students/${c.id}`,
        as: 'adminA',
        body: { available: false },
        expect: 200,
      },
      {
        method: 'get',
        path: `/api/students/alumni`,
        as: 'adminA',
        expect: 200,
      },
      {
        method: 'patch',
        path: (c) => `/api/students/${c.id}`,
        as: 'adminA',
        body: { available: true },
        expect: 200,
      },
      {
        method: 'get',
        path: (c) => `/api/students/${c.id}/image/upload-url?filename=p.jpg&contentType=image/jpeg`,
        as: 'adminA',
        expect: 200,
        save: (b, c) => (c.key = b.data.key),
        check: (b, c) => expect(b.data.key).toMatch(new RegExp(`^${c.schoolA}/students/`)),
      },
      {
        method: 'put',
        path: (c) => `/api/students/${c.id}/image`,
        as: 'adminA',
        body: (c) => ({ key: c.key }),
        expect: 200,
      },
      {
        method: 'put',
        path: (c) => `/api/students/${c.id}/image`,
        as: 'adminA',
        body: { key: '999999/x.jpg' },
        expect: 403,
      },
      { method: 'delete', path: (c) => `/api/students/${c.id}/image`, as: 'adminA', expect: 200 },
      {
        method: 'get',
        path: (c) => `/api/students/${c.id}/attendance?${Y}`,
        as: 'adminA',
        expect: 200,
      },
      {
        method: 'post',
        path: (c) => `/api/students/${c.id}/testimonials`,
        as: 'adminA',
        expect: 200,
        binary: true,
      },
      {
        method: 'post',
        path: '/api/students/password-rotations',
        as: 'adminA',
        body: (c) => ({ studentIds: [c.id] }),
        expect: 200,
        binary: true,
      },
      {
        method: 'post',
        path: '/api/students/password-rotations',
        as: 'adminB',
        host: 'b',
        body: (c) => ({ studentIds: [c.id] }),
        expect: 404,
      },
      {
        method: 'delete',
        path: '/api/students',
        as: 'adminA',
        body: (c) => ({ studentIds: [c.id] }),
        expect: 200,
        check: (b) => expect(b.data.deletedCount).toBe(1),
      },
      { method: 'delete', path: (c) => `/api/students/${c.id}`, as: 'adminA', expect: 404 },
      {
        method: 'patch',
        path: `/api/students/${MISSING_ID}`,
        as: 'adminA',
        body: { available: true },
        expect: 404,
      },
    ]);
    expect(Buffer.isBuffer(bodies[0])).toBe(true);
    // keep `call` imported for ad-hoc header checks
    const res = await call(w, 'adminA', 'get', `/api/students?${Y}`);
    expect(res.status).toBe(200);
  });
});
