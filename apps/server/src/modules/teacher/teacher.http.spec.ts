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

describeHttp('teachers + head message (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await teardownWorld(w); // teachers and head_msg cascade with their school
  });

  const row = (over = {}) => ({
    name: 'Http Teacher',
    email: `http-${Date.now()}@example.test`,
    phone: '01711111111',
    designation: 'Assistant Teacher',
    address: 'Dhaka',
    ...over,
  });
  const UP = 'filename=p.png&contentType=image/png';

  test('roles', async () => {
    await run(w, [
      // the list is public
      { method: 'get', path: '/api/teachers', expect: 200 },
      ...denied('post', '/api/teachers', ['adminA'], { teachers: [row()] }),
      ...denied('post', '/api/teachers/password-rotations', ['adminA'], { teacherIds: [1] }),
      ...denied('post', '/api/teachers/email-check', ['adminA'], { emails: ['a@b.test'] }),
      ...denied('patch', '/api/teachers/1', ['adminA'], row()),
      ...denied('delete', '/api/teachers/1'),
      ...denied('put', '/api/teachers/me/password', ['teacherA'], {
        currentPassword: 'a',
        newPassword: 'long-enough',
      }),
      ...denied('get', `/api/teachers/1/image/upload-url?${UP}`, ['adminA', 'teacherA']),
      ...denied('put', '/api/teachers/1/image', ['adminA', 'teacherA'], { key: 'k' }),
      ...denied('delete', '/api/teachers/1/signature', ['adminA', 'teacherA']),
      { method: 'get', path: '/api/head-message', expect: 200 },
      ...denied('put', '/api/head-message', ['adminA'], { message: 'x' }),
    ]);
  });

  test('validation', async () => {
    await run(w, [
      { method: 'get', path: '/api/teachers?limit=500', expect: 400 },
      { method: 'get', path: '/api/teachers?page=0', expect: 400 },
      { method: 'post', path: '/api/teachers', as: 'adminA', body: { teachers: [] }, expect: 400 },
      {
        method: 'post',
        path: '/api/teachers',
        as: 'adminA',
        body: { teachers: [row({ phone: '123' })] },
        expect: 400,
      },
      {
        method: 'post',
        path: '/api/teachers',
        as: 'adminA',
        body: {
          teachers: [row({ email: 'dup@example.test' }), row({ email: 'dup@example.test' })],
        },
        expect: 400,
      },
      { method: 'post', path: '/api/teachers/email-check', as: 'adminA', body: {}, expect: 400 },
      {
        method: 'post',
        path: '/api/teachers/email-check',
        as: 'adminA',
        body: { emails: [] },
        expect: 400,
      },
      { method: 'patch', path: '/api/teachers/abc', as: 'adminA', body: row(), expect: 400 },
      { method: 'patch', path: '/api/teachers/1', as: 'adminA', body: {}, expect: 400 },
      {
        method: 'post',
        path: '/api/teachers/password-rotations',
        as: 'adminA',
        body: {},
        expect: 400,
      },
      {
        method: 'put',
        path: '/api/teachers/me/password',
        as: 'teacherA',
        body: { currentPassword: 'a', newPassword: 'short' },
        expect: 400,
      },
      { method: 'get', path: '/api/teachers/1/image/upload-url', as: 'adminA', expect: 400 },
      { method: 'put', path: '/api/teachers/1/image', as: 'adminA', body: {}, expect: 400 },
      {
        method: 'put',
        path: '/api/head-message',
        as: 'adminA',
        body: { teacherId: 0 },
        expect: 400,
      },
    ]);
  });

  test('lifecycle with cross-school isolation, self-service and the public profile', async () => {
    const mine = row();
    await run(w, [
      {
        method: 'post',
        path: '/api/teachers',
        as: 'adminA',
        body: { teachers: [mine] },
        expect: 201,
        save: (b, c) => (c.t = b.data.teachers[0].id),
        check: (b) => {
          expect(b.data.inserted_count).toBe(1);
          expect(b.data.teachers[0]).not.toHaveProperty('password');
          expect(typeof b.data.excelBuffer).toBe('string');
          expect(b.data.credentials[0]).toMatchObject({
            email: mine.email,
            password: expect.any(String),
          });
        },
      },
      {
        method: 'post',
        path: '/api/teachers/email-check',
        as: 'adminA',
        body: { emails: [mine.email.toUpperCase(), 'free@example.test'] },
        expect: 201,
        check: (b) =>
          expect(b.data.taken).toEqual([{ email: mine.email, name: mine.name, removed: false }]),
      },
      {
        // email is unique across schools: another school sees it taken, but not by whom
        method: 'post',
        path: '/api/teachers/email-check',
        as: 'adminB',
        host: 'b',
        body: { emails: [mine.email] },
        expect: 201,
        check: (b) =>
          expect(b.data.taken).toEqual([{ email: mine.email, name: '', removed: false }]),
      },
      // email is already taken
      {
        method: 'post',
        path: '/api/teachers',
        as: 'adminA',
        body: { teachers: [mine] },
        expect: 400,
      },
      {
        method: 'get',
        path: '/api/teachers',
        as: 'adminA',
        expect: 200,
        check: (b, c) => {
          const t = find(b.data, (o) => o.id === c.t);
          expect(t).toMatchObject({ email: mine.email, school_id: c.schoolA });
          expect(t).not.toHaveProperty('password');
          expect(find(b.data, (o) => o.id === c.teacherB)).toBeUndefined();
        },
      },
      {
        // anonymous visitors get the trimmed profile
        method: 'get',
        path: '/api/teachers?search=Http',
        expect: 200,
        check: (b, c) => {
          const t = find(b.data, (o) => o.id === c.t);
          expect(t).toBeDefined();
          // public directory fields only (publicPersonnelDto.util.ts): never internals
          expect(t).not.toHaveProperty('password');
          expect(t).not.toHaveProperty('school_id');
        },
      },
      {
        method: 'patch',
        path: (c) => `/api/teachers/${c.t}`,
        as: 'adminB',
        host: 'b',
        body: row(),
        expect: 404,
      },
      {
        method: 'delete',
        path: (c) => `/api/teachers/${c.t}`,
        as: 'adminB',
        host: 'b',
        expect: 404,
      },
      {
        method: 'patch',
        path: (c) => `/api/teachers/${c.t}`,
        as: 'adminA',
        body: { ...mine, designation: 'Senior Teacher' },
        expect: 200,
        check: (b) => expect(b.data).toMatchObject({ designation: 'Senior Teacher' }),
      },
      {
        method: 'patch',
        path: `/api/teachers/${MISSING_ID}`,
        as: 'adminA',
        body: mine,
        expect: 404,
      },

      // photo: tenant-prefixed key, own id only for teachers
      {
        method: 'get',
        path: (c) => `/api/teachers/${c.teacherA}/image/upload-url?${UP}`,
        as: 'teacherA',
        expect: 200,
        save: (b, c) => (c.key = b.data.key),
        check: (b, c) => expect(b.data.key).toMatch(new RegExp(`^${c.schoolA}/teachers/`)),
      },
      {
        method: 'get',
        path: (c) => `/api/teachers/${c.t}/image/upload-url?${UP}`,
        as: 'teacherA',
        expect: 403,
      },
      {
        method: 'get',
        path: (c) => `/api/teachers/${c.teacherA}/signature/upload-url?${UP}`,
        as: 'adminB',
        host: 'b',
        expect: 404,
      },
      {
        method: 'put',
        path: (c) => `/api/teachers/${c.teacherA}/image`,
        as: 'teacherA',
        body: (c: any) => ({ key: c.key }),
        expect: 200,
        check: (b, c) => expect(b.data).toMatchObject({ image: c.key }),
      },
      {
        method: 'put',
        path: (c) => `/api/teachers/${c.teacherA}/image`,
        as: 'teacherA',
        body: (c: any) => ({ key: `${c.schoolB}/teachers/x.png` }),
        expect: 403,
      },
      {
        method: 'put',
        path: (c) => `/api/teachers/${c.t}/image`,
        as: 'teacherA',
        body: { key: 'k' },
        expect: 403,
      },
      {
        method: 'delete',
        path: (c) => `/api/teachers/${c.teacherA}/image`,
        as: 'teacherA',
        expect: 200,
      },
      {
        method: 'delete',
        path: (c) => `/api/teachers/${c.teacherA}/signature`,
        as: 'teacherA',
        expect: 200,
      },

      // own password
      {
        method: 'put',
        path: '/api/teachers/me/password',
        as: 'teacherA',
        body: { currentPassword: 'wrong-password', newPassword: 'New-pass-12' },
        expect: 400,
        check: (b) => expect(b.message).toMatch(/incorrect/),
      },
      {
        method: 'put',
        path: '/api/teachers/me/password',
        as: 'teacherA',
        body: { currentPassword: 'Fixture-pass-1', newPassword: 'New-pass-12' },
        expect: 200,
      },

      // bulk rotation: own school's teachers only
      {
        method: 'post',
        path: '/api/teachers/password-rotations',
        as: 'adminA',
        body: (c: any) => ({ teacherIds: [c.teacherB] }),
        expect: 404,
      },
      {
        method: 'post',
        path: '/api/teachers/password-rotations',
        as: 'adminA',
        body: (c: any) => ({ teacherIds: [c.t, c.t] }),
        binary: true,
        expect: 201,
      },
      {
        // the app's form: the new password comes back once, as JSON
        method: 'post',
        path: '/api/teachers/password-rotations?format=json',
        as: 'adminA',
        body: (c: any) => ({ teacherIds: [c.t] }),
        expect: 201,
        check: (b, c) => {
          expect(b.data.teachers).toEqual([
            expect.objectContaining({ id: c.t, password: expect.any(String) }),
          ]);
          expect(typeof b.data.excelBuffer).toBe('string');
        },
      },

      // head message
      {
        method: 'put',
        path: '/api/head-message',
        as: 'adminA',
        body: (c: any) => ({ teacherId: c.teacherB }),
        expect: 404,
      },
      {
        method: 'put',
        path: '/api/head-message',
        as: 'adminA',
        body: (c: any) => ({ teacherId: c.teacherA, message: 'Welcome', headRole: 'Headmaster' }),
        expect: 200,
      },
      {
        method: 'get',
        path: '/api/head-message',
        expect: 200,
        check: (b, c) =>
          expect(b.data).toMatchObject({
            head_message: 'Welcome',
            head_role: 'Headmaster',
            teacher: { id: c.teacherA },
          }),
      },
      {
        // school B has none
        method: 'get',
        path: '/api/head-message',
        host: 'b',
        expect: 200,
        check: (b) => expect(b.data).toBeNull(),
      },

      // soft delete
      { method: 'delete', path: (c) => `/api/teachers/${c.t}`, as: 'adminA', expect: 200 },
      { method: 'delete', path: (c) => `/api/teachers/${c.t}`, as: 'adminA', expect: 404 },
      {
        method: 'get',
        path: '/api/teachers',
        as: 'adminA',
        expect: 200,
        check: (b, c) => expect(find(b.data, (o) => o.id === c.t)).toBeUndefined(),
      },
    ]);
  });
});
