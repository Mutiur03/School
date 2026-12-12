import {
  MISSING_ID,
  clearRedis,
  denied,
  describeHttp,
  find,
  run,
  setupWorld,
  teardownWorld,
} from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';

describeHttp('notices (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
    await clearRedis(['notices:*']);
  });
  afterAll(async () => {
    await teardownWorld(w);
  });

  const URL = '/api/notices/upload-url?filename=n.pdf&contentType=application/pdf';

  test('roles: list is public, writes and upload URLs are admin only', async () => {
    await run(w, [
      { method: 'get', path: '/api/notices', expect: 200 },
      ...denied('get', URL),
      ...denied('post', '/api/notices', ['adminA'], { title: 't', key: 'k' }),
      ...denied('patch', '/api/notices/1', ['adminA'], { title: 't' }),
      ...denied('delete', '/api/notices/1'),
      ...denied('post', '/api/notices/1/texts', ['adminA'], { classes: [6], message: 'hi' }),
    ]);
  });

  test('validation', async () => {
    await run(w, [
      { method: 'get', path: '/api/notices?limit=0', expect: 400 },
      { method: 'get', path: '/api/notices/upload-url', as: 'adminA', expect: 400 },
      { method: 'post', path: '/api/notices', as: 'adminA', body: {}, expect: 400 },
      {
        method: 'post',
        path: '/api/notices',
        as: 'adminA',
        body: { title: 'x'.repeat(300), key: 'k' },
        expect: 400,
      },
      {
        method: 'post',
        path: '/api/notices',
        as: 'adminA',
        body: { title: 't', key: 'k', school_id: 1 },
        expect: 400,
      },
      {
        method: 'post',
        path: '/api/notices',
        as: 'adminA',
        body: { title: 't', key: 'k', created_at: 'soon' },
        expect: 400,
      },
      // needs a message or a PDF
      { method: 'post', path: '/api/notices', as: 'adminA', body: { title: 't' }, expect: 400 },
      // app-only needs an audience
      {
        method: 'post',
        path: '/api/notices',
        as: 'adminA',
        body: { title: 't', body: 'm', is_public: false },
        expect: 400,
      },
      {
        method: 'post',
        path: '/api/notices/1/texts',
        as: 'adminA',
        body: { classes: [], message: 'hi' },
        expect: 400,
      },
      {
        method: 'post',
        path: '/api/notices/1/texts',
        as: 'adminA',
        body: { classes: [6], sections: [{ class: 6, section: 'x'.repeat(21) }], message: 'hi' },
        expect: 400,
      },
      {
        method: 'post',
        path: `/api/notices/${MISSING_ID}/texts`,
        as: 'adminA',
        body: { classes: [6], message: 'hi' },
        expect: 404,
      },
      {
        method: 'patch',
        path: '/api/notices/abc',
        as: 'adminA',
        body: { title: 't' },
        expect: 400,
      },
      {
        method: 'patch',
        path: '/api/notices/1',
        as: 'adminA',
        body: { pinned: true },
        expect: 400,
      },
    ]);
  });

  test('upload → create → list → update → delete, isolated per school', async () => {
    const { sideEffects } = await run(w, [
      {
        method: 'get',
        path: URL,
        as: 'adminA',
        expect: 200,
        save: (b, c) => (c.k = b.data.key),
        check: (b, c) => {
          expect(b.data.key).toMatch(new RegExp(`^${c.schoolA}/notices/.+\\.pdf$`));
          expect(b.data.uploadUrl).toContain(b.data.key);
        },
      },
      // school B cannot attach school A's object
      {
        method: 'post',
        path: '/api/notices',
        as: 'adminB',
        host: 'b',
        body: (c) => ({ title: 'Stolen', key: c.k }),
        expect: 403,
      },
      {
        method: 'post',
        path: '/api/notices',
        as: 'adminA',
        body: (c) => ({ title: 'REST notice', key: c.k }),
        expect: 201,
        save: (b, c) => (c.n = b.data.id),
        check: (b) => expect(b.data).toMatchObject({ title: 'REST notice' }),
      },
      {
        method: 'get',
        path: '/api/notices?limit=5',
        expect: 200,
        check: (b, c) =>
          expect(find(b.data, (o) => o.id === c.n)).toMatchObject({ title: 'REST notice' }),
      },
      {
        method: 'get',
        path: '/api/notices',
        host: 'b',
        expect: 200,
        check: (b, c) => expect(find(b.data, (o) => o.id === c.n)).toBeUndefined(),
      },
      {
        method: 'patch',
        path: (c) => `/api/notices/${c.n}`,
        as: 'adminB',
        host: 'b',
        body: { title: 'x' },
        expect: 404,
      },
      {
        method: 'delete',
        path: (c) => `/api/notices/${c.n}`,
        as: 'adminB',
        host: 'b',
        expect: 404,
      },
      {
        method: 'patch',
        path: (c) => `/api/notices/${c.n}`,
        as: 'adminA',
        body: { title: 'Renamed' },
        expect: 200,
        check: (b) => expect(b.data.title).toBe('Renamed'),
      },
      {
        method: 'get',
        path: '/api/notices',
        expect: 200,
        check: (b, c) => expect(find(b.data, (o) => o.id === c.n)?.title).toBe('Renamed'),
      },
      {
        method: 'patch',
        path: `/api/notices/${MISSING_ID}`,
        as: 'adminA',
        body: { title: 'x' },
        expect: 404,
      },
      { method: 'delete', path: (c) => `/api/notices/${c.n}`, as: 'adminA', expect: 200 },
      { method: 'delete', path: (c) => `/api/notices/${c.n}`, as: 'adminA', expect: 404 },
    ]);
    expect(sideEffects.some((l) => l.startsWith('S3 DELETE') && l.includes('/notices/'))).toBe(
      true,
    );
  });

  test('who sees what: website, class, teacher, admin; scheduled; texts rules', async () => {
    const later = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const ids = (b: any) => (b.data as any[]).map((o) => o.id);
    await run(w, [
      {
        method: 'post',
        path: '/api/notices',
        as: 'adminA',
        body: { title: 'For everyone', body: 'Open day on Friday' },
        expect: 201,
        save: (b, c) => (c.pub = b.data.id),
        check: (b) =>
          expect(b.data).toMatchObject({ body: 'Open day on Friday', is_public: true, file: null }),
      },
      {
        method: 'post',
        path: '/api/notices',
        as: 'adminA',
        body: { title: 'Class 6 only', body: 'Bring crayons', is_public: false, for_classes: [6] },
        expect: 201,
        save: (b, c) => (c.c6 = b.data.id),
      },
      {
        method: 'post',
        path: '/api/notices',
        as: 'adminA',
        body: { title: 'Staff only', body: 'Meeting at 2', is_public: false, for_teachers: true },
        expect: 201,
        save: (b, c) => (c.staff = b.data.id),
      },
      {
        method: 'post',
        path: '/api/notices',
        as: 'adminA',
        body: { title: 'Next week', body: 'Later', created_at: later },
        expect: 201,
        save: (b, c) => (c.later = b.data.id),
      },
      {
        method: 'get',
        path: '/api/notices',
        expect: 200,
        check: (b, c) => {
          expect(ids(b)).toContain(c.pub);
          expect(ids(b)).not.toEqual(expect.arrayContaining([c.c6]));
          expect(ids(b)).not.toEqual(expect.arrayContaining([c.staff]));
          expect(ids(b)).not.toEqual(expect.arrayContaining([c.later]));
        },
      },
      {
        method: 'get',
        path: '/api/notices',
        as: 'studentA',
        expect: 200,
        check: (b, c) => {
          expect(ids(b)).toEqual(expect.arrayContaining([c.pub, c.c6]));
          expect(ids(b)).not.toEqual(expect.arrayContaining([c.staff]));
          expect(ids(b)).not.toEqual(expect.arrayContaining([c.later]));
        },
      },
      {
        method: 'get',
        path: '/api/notices',
        as: 'teacherA',
        expect: 200,
        check: (b, c) => {
          expect(ids(b)).toEqual(expect.arrayContaining([c.pub, c.staff]));
          expect(ids(b)).not.toEqual(expect.arrayContaining([c.c6]));
        },
      },
      {
        method: 'get',
        path: '/api/notices',
        as: 'adminA',
        expect: 200,
        check: (b, c) =>
          expect(ids(b)).toEqual(expect.arrayContaining([c.pub, c.c6, c.staff, c.later])),
      },
      // school B's admin token on school A's host reads like the website
      {
        method: 'get',
        path: '/api/notices',
        as: 'adminB',
        expect: 200,
        check: (b, c) => expect(ids(b)).not.toEqual(expect.arrayContaining([c.later])),
      },
      // make the class-6 notice public: the website sees it now
      {
        method: 'patch',
        path: (c) => `/api/notices/${c.c6}`,
        as: 'adminA',
        body: { is_public: true },
        expect: 200,
        check: (b) => expect(b.data).toMatchObject({ is_public: true, for_classes: [] }),
      },
      {
        method: 'get',
        path: '/api/notices',
        expect: 200,
        check: (b, c) => expect(ids(b)).toContain(c.c6),
      },
      // a message-only notice cannot lose its message
      {
        method: 'patch',
        path: (c) => `/api/notices/${c.pub}`,
        as: 'adminA',
        body: { body: null },
        expect: 400,
      },
      // texts: not about a scheduled notice; class with nobody; class with no guardian phone
      {
        method: 'post',
        path: (c) => `/api/notices/${c.later}/texts`,
        as: 'adminA',
        body: { classes: [6], message: 'hi' },
        expect: 400,
      },
      {
        method: 'post',
        path: (c) => `/api/notices/${c.pub}/texts`,
        as: 'adminA',
        body: { classes: [12], message: 'hi' },
        expect: 400,
      },
      {
        method: 'post',
        path: (c) => `/api/notices/${c.pub}/texts`,
        as: 'adminA',
        body: { classes: [6], sections: [{ class: 6, section: 'A' }], message: 'hi' },
        expect: 400,
        check: (b) => expect(JSON.stringify(b)).toContain('No valid phone numbers'),
      },
      {
        method: 'post',
        path: (c) => `/api/notices/${c.pub}/texts`,
        as: 'adminB',
        host: 'b',
        body: { classes: [6], message: 'hi' },
        expect: 404,
      },
      ...['pub', 'c6', 'staff', 'later'].map((k) => ({
        method: 'delete' as const,
        path: (c: Record<string, any>) => `/api/notices/${c[k]}`,
        as: 'adminA' as const,
        expect: 200,
      })),
    ]);
  });
});
