import { randomUUID } from 'node:crypto';
import {
  MISSING_ID,
  call,
  clearRedis,
  denied,
  describeHttp,
  find,
  run,
  setupWorld,
  teardownWorld,
} from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';

// HTTP contract for /api/admission-settings, /api/admission-forms and /api/admission-results.
// Rows created here belong to the two fixture schools and cascade away with them.
describeHttp('admission (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
    await clearRedis(['admission:*']);
  });
  afterAll(async () => {
    await teardownWorld(w);
  });

  const PHOTO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('jpg bytes')]);
  const openAdmission = (...hosts: ('a' | 'b')[]) =>
    run(
      w,
      hosts.map((host) => ({
        method: 'put',
        path: '/api/admission-settings',
        as: host === 'a' ? 'adminA' : 'adminB',
        host,
        body: { admission_year: 2026, admission_open: true },
        expect: 200,
      })),
    );

  const NOTICE = '/api/admission-settings/upload-url';

  test('settings: read is public, writes are admin only, bodies are validated', async () => {
    await run(w, [
      { method: 'get', path: '/api/admission-settings', expect: 200 },
      ...denied('put', '/api/admission-settings', ['adminA'], { admission_year: 2026 }),
      ...denied('delete', '/api/admission-settings/notice'),
      ...denied('post', NOTICE, ['adminA'], { filename: 'n.pdf', filetype: 'application/pdf' }),
      { method: 'put', path: '/api/admission-settings', as: 'adminA', body: {}, expect: 400 },
      {
        method: 'put',
        path: '/api/admission-settings',
        as: 'adminA',
        body: { admission_year: '' },
        expect: 400,
      },
      {
        method: 'post',
        path: NOTICE,
        as: 'adminA',
        body: { filename: 'n.png', filetype: 'image/png' },
        expect: 400,
      },
    ]);
  });

  test('settings: upload → save → read → remove notice, isolated per school', async () => {
    await run(w, [
      {
        method: 'post',
        path: NOTICE,
        as: 'adminA',
        body: { filename: 'n.pdf', filetype: 'application/pdf' },
        expect: 201,
        save: (b, c) => (c.key = b.data.key),
        check: (b, c) => expect(b.data.key).toMatch(new RegExp(`^${c.schoolA}/notices/`)),
      },
      {
        method: 'put',
        path: '/api/admission-settings',
        as: 'adminB',
        host: 'b',
        body: (c) => ({ admission_year: 2026, notice_key: c.key }),
        expect: 403,
      },
      {
        method: 'put',
        path: '/api/admission-settings',
        as: 'adminA',
        body: (c) => ({ admission_year: 2026, admission_open: true, notice_key: c.key }),
        expect: 200,
        check: (b, c) => expect(b.data).toMatchObject({ admission_open: true, notice_key: c.key }),
      },
      {
        method: 'get',
        path: '/api/admission-settings',
        expect: 200,
        check: (b) => expect(b.data).toMatchObject({ admission_year: 2026, admission_open: true }),
      },
      {
        method: 'get',
        path: '/api/admission-settings',
        host: 'b',
        expect: 200,
        check: (b) => expect(b.data.admission_open).toBe(false),
      },
      {
        method: 'delete',
        path: '/api/admission-settings/notice',
        as: 'adminA',
        expect: 200,
        check: (b) => expect(b.data.notice_key).toBeNull(),
      },
      {
        method: 'delete',
        path: '/api/admission-settings/notice',
        as: 'adminB',
        host: 'b',
        expect: 404,
      },
    ]);
  });

  test('forms: public submit is validated, admin routes are protected', async () => {
    const id = randomUUID();
    await run(w, [
      {
        method: 'post',
        path: '/api/admission-forms',
        body: { father_phone: '0'.repeat(12) },
        expect: 400,
      },
      { method: 'post', path: '/api/admission-forms/upload-url', body: {}, expect: 400 },
      { method: 'post', path: '/api/admission-forms/lookup', body: {}, expect: 400 },
      ...denied('get', '/api/admission-forms'),
      ...denied('get', '/api/admission-forms/excel'),
      ...denied('get', '/api/admission-forms/photos'),
      ...denied('delete', `/api/admission-forms/${id}`),
      { method: 'get', path: '/api/admission-forms/not-a-uuid', expect: 400 },
      { method: 'get', path: `/api/admission-forms/${id}`, expect: 404 },
      { method: 'get', path: `/api/admission-forms/${id}/pdf`, expect: 404 },
      {
        method: 'patch',
        path: `/api/admission-forms/${id}/status`,
        body: { status: 'x' },
        expect: 400,
      },
      {
        method: 'patch',
        path: `/api/admission-forms/${id}/status`,
        body: { status: 'approved' },
        expect: 404,
      },
    ]);
  });

  test('forms: closed admission and unwanted files are refused', async () => {
    const upload = '/api/admission-forms/upload-url';
    const jpg = { filename: 'p.jpg', filetype: 'image/jpeg', filesize: 1000 };
    // School B never opened admission.
    await run(w, [
      { method: 'post', path: upload, host: 'b', body: jpg, expect: 403 },
      {
        method: 'post',
        path: '/api/admission-forms',
        host: 'b',
        body: { student_name_en: 'Closed' },
        expect: 403,
      },
    ]);
    await openAdmission('a');
    const bad = [
      { ...jpg, filename: 'p.html', filetype: 'text/html' },
      { ...jpg, filename: 'p.html' },
      { ...jpg, filetype: 'image/svg+xml' },
      { ...jpg, filesize: 2 * 1024 * 1024 + 1 },
      { ...jpg, filesize: 0 },
      { filename: 'p.jpg', filetype: 'image/jpeg' },
    ];
    await run(w, [
      ...bad.map((body) => ({ method: 'post' as const, path: upload, body, expect: 400 })),
      { method: 'post', path: upload, body: jpg, expect: 201 },
    ]);
  });

  test('forms: apply (public) → edit → confirm → locked → admin list/status/delete', async () => {
    await openAdmission('a', 'b');
    const { ctx } = await run(w, [
      {
        method: 'post',
        path: '/api/admission-forms/upload-url',
        body: {
          filename: 'p.jpg',
          filetype: 'image/jpeg',
          filesize: PHOTO.length,
          admissionClass: '6',
          serialNo: '1',
          name: 'Rafi',
        },
        expect: 201,
        save: (b, c) => {
          c.photo = b.data.key;
          c.photoUrl = b.data.url;
        },
        check: (b, c) => expect(b.data.key).toMatch(new RegExp(`^${c.schoolA}/admission/`)),
      },
    ]);
    // the browser uploads straight to storage; a form naming a photo that never arrived is refused
    const early = await call(w, 'none', 'post', '/api/admission-forms').send({
      student_name_en: 'Early',
      photo_path: ctx.photo,
    });
    expect(early.status).toBe(400);
    const put = await fetch(ctx.photoUrl, {
      method: 'PUT',
      headers: { 'content-type': 'image/jpeg' },
      body: PHOTO,
    });
    expect(put.status).toBe(200);

    const { sideEffects } = await run(
      w,
      [
        // a status or school_id in the public body is ignored, never applied
        {
          method: 'post',
          path: '/api/admission-forms',
          body: (c) => ({
            student_name_en: 'Rafi',
            birth_reg_no: '20141234567890123',
            admission_user_id: 'U-HTTP-1',
            father_phone: '01711111111',
            photo_path: c.photo,
            status: 'approved',
            school_id: c.schoolB,
          }),
          expect: 201,
          save: (b, c) => (c.form = b.data.id),
          check: (b) => expect(b.data.status).toBe('pending'),
        },
        {
          method: 'post',
          path: '/api/admission-forms',
          body: { student_name_en: 'Dup', birth_reg_no: '20141234567890123' },
          expect: 400,
          check: (b) => expect(b.errors[0]).toMatchObject({ field: 'birthRegNo' }),
        },
        // the same birth number is free in the other school
        {
          method: 'post',
          path: '/api/admission-forms',
          host: 'b',
          body: { student_name_en: 'Other', birth_reg_no: '20141234567890123' },
          expect: 201,
        },
        {
          method: 'post',
          path: '/api/admission-forms',
          body: (c) => ({ student_name_en: 'Thief', photo_path: `${c.schoolB}/admission/x.jpg` }),
          expect: 403,
        },
        // a notice of the same school, and a photo another form already used
        {
          method: 'post',
          path: '/api/admission-forms',
          body: (c) => ({ student_name_en: 'Thief', photo_path: `${c.schoolA}/notices/x.pdf` }),
          expect: 403,
        },
        {
          method: 'post',
          path: '/api/admission-forms',
          body: (c) => ({ student_name_en: 'Thief', photo_path: c.photo }),
          expect: 403,
        },
        {
          method: 'patch',
          path: (c) => `/api/admission-forms/${c.form}`,
          body: (c) => ({ student_name_en: 'Thief', photo_path: `${c.schoolA}/notices/x.pdf` }),
          expect: 403,
        },
        {
          method: 'get',
          path: (c) => `/api/admission-forms/${c.form}`,
          expect: 200,
          check: (b) =>
            expect(b.data).toMatchObject({ student_name_en: 'Rafi', status: 'pending' }),
        },
        { method: 'get', path: (c) => `/api/admission-forms/${c.form}`, host: 'b', expect: 404 },
        {
          method: 'post',
          path: '/api/admission-forms/lookup',
          body: { admission_user_id: 'U-HTTP-1', phone: '01711111111' },
          expect: 200,
          check: (b, c) => expect(b.data).toEqual({ id: c.form }),
        },
        {
          method: 'post',
          path: '/api/admission-forms/lookup',
          body: { admission_user_id: 'U-HTTP-1', phone: '01722222222' },
          expect: 404,
        },
        {
          method: 'post',
          path: '/api/admission-forms/lookup',
          host: 'b',
          body: { admission_user_id: 'U-HTTP-1', phone: '01711111111' },
          expect: 404,
        },
        {
          method: 'patch',
          path: (c) => `/api/admission-forms/${c.form}`,
          body: { student_name_en: 'Rafi Edited' },
          expect: 200,
          check: (b) => expect(b.data.student_name_en).toBe('Rafi Edited'),
        },
        {
          method: 'patch',
          path: (c) => `/api/admission-forms/${c.form}/status`,
          body: { status: 'pending' },
          expect: 403,
        },
        {
          method: 'patch',
          path: (c) => `/api/admission-forms/${c.form}/status`,
          body: { status: 'approved' },
          expect: 200,
          check: (b) => expect(b.data.status).toBe('approved'),
        },
        // approved: the applicant can no longer edit, the admin still can
        {
          method: 'patch',
          path: (c) => `/api/admission-forms/${c.form}`,
          body: { student_name_en: 'Late' },
          expect: 403,
        },
        {
          method: 'patch',
          path: (c) => `/api/admission-forms/${c.form}`,
          as: 'adminA',
          body: { student_name_en: 'Admin Edit' },
          expect: 200,
        },
        {
          method: 'get',
          path: '/api/admission-forms?page=1&limit=10&status=approved',
          as: 'adminA',
          expect: 200,
          check: (b, c) => {
            expect(b.data.meta).toMatchObject({ page: 1, limit: 10 });
            expect(find(b.data.data, (o) => o.id === c.form)).toMatchObject({ status: 'approved' });
          },
        },
        {
          method: 'get',
          path: '/api/admission-forms?page=1&limit=10',
          as: 'adminB',
          host: 'b',
          expect: 200,
          check: (b, c) => expect(find(b.data.data, (o) => o.id === c.form)).toBeUndefined(),
        },
        {
          method: 'get',
          path: '/api/admission-forms/excel',
          as: 'adminA',
          binary: true,
          expect: 200,
        },
        {
          method: 'patch',
          path: (c) => `/api/admission-forms/${c.form}/status`,
          as: 'adminA',
          body: { status: 'pending' },
          expect: 200,
        },
        {
          method: 'delete',
          path: (c) => `/api/admission-forms/${c.form}`,
          as: 'adminB',
          host: 'b',
          expect: 404,
        },
        {
          method: 'delete',
          path: (c) => `/api/admission-forms/${c.form}`,
          as: 'adminA',
          expect: 200,
        },
        {
          method: 'delete',
          path: (c) => `/api/admission-forms/${c.form}`,
          as: 'adminA',
          expect: 404,
        },
      ],
      ctx,
    );
    expect(sideEffects.some((l) => l.startsWith('S3 DELETE'))).toBe(true);
  });

  test('results: public read, admin write, validation', async () => {
    await run(w, [
      { method: 'get', path: '/api/admission-results', expect: 200 },
      { method: 'get', path: '/api/admission-results/abc', expect: 400 },
      { method: 'get', path: `/api/admission-results/${MISSING_ID}`, expect: 404 },
      ...denied('post', '/api/admission-results', ['adminA'], {
        class_name: '6',
        admission_year: 2026,
      }),
      ...denied('patch', '/api/admission-results/1', ['adminA'], {}),
      ...denied('delete', '/api/admission-results/1'),
      ...denied('post', '/api/admission-results/upload-urls', ['adminA'], {}),
      ...denied('post', '/api/admission-results/multipart/part-urls', ['adminA'], {}),
      ...denied('post', '/api/admission-results/multipart/completions', ['adminA'], {}),
      { method: 'post', path: '/api/admission-results', as: 'adminA', body: {}, expect: 400 },
      {
        method: 'post',
        path: '/api/admission-results/upload-urls',
        as: 'adminA',
        body: { files: [], className: '6', admissionYear: 2026 },
        expect: 400,
      },
    ]);
  });

  test('results: upload → create → duplicate → update → delete, isolated per school', async () => {
    const { sideEffects } = await run(w, [
      {
        method: 'post',
        path: '/api/admission-results/upload-urls',
        as: 'adminA',
        body: {
          files: [
            { filename: 'm.pdf', contentType: 'application/pdf', fileSize: 10, type: 'merit_list' },
          ],
          className: '6',
          admissionYear: 2026,
        },
        expect: 201,
        save: (b, c) => (c.key = b.data[0].key),
        check: (b, c) => {
          expect(b.data[0]).toMatchObject({ success: true, mode: 'simple' });
          expect(b.data[0].key).toMatch(
            new RegExp(`^${c.schoolA}/admission-results/2026/class-6/`),
          );
        },
      },
      {
        method: 'post',
        path: '/api/admission-results/multipart/part-urls',
        as: 'adminB',
        host: 'b',
        body: (c) => ({ key: c.key, uploadId: 'u', partNumber: 1 }),
        expect: 403,
      },
      {
        method: 'post',
        path: '/api/admission-results',
        as: 'adminB',
        host: 'b',
        body: (c) => ({ class_name: '6', admission_year: 2026, merit_list: c.key }),
        expect: 403,
      },
      {
        method: 'post',
        path: '/api/admission-results',
        as: 'adminA',
        body: (c) => ({ class_name: '6', admission_year: 2026, merit_list: c.key }),
        expect: 201,
        save: (b, c) => (c.r = b.data.id),
        check: (b) => expect(b.data).toMatchObject({ class_name: '6', admission_year: 2026 }),
      },
      {
        method: 'post',
        path: '/api/admission-results',
        as: 'adminA',
        body: { class_name: '6', admission_year: 2026 },
        expect: 409,
      },
      {
        method: 'get',
        path: '/api/admission-results?class_name=6&admission_year=2026',
        expect: 200,
        check: (b, c) => expect(find(b.data, (o) => o.id === c.r)).toBeDefined(),
      },
      {
        method: 'get',
        path: '/api/admission-results',
        host: 'b',
        expect: 200,
        check: (b, c) => expect(find(b.data, (o) => o.id === c.r)).toBeUndefined(),
      },
      { method: 'get', path: (c) => `/api/admission-results/${c.r}`, host: 'b', expect: 404 },
      {
        method: 'patch',
        path: (c) => `/api/admission-results/${c.r}`,
        as: 'adminB',
        host: 'b',
        body: { class_name: '7' },
        expect: 404,
      },
      {
        method: 'patch',
        path: (c) => `/api/admission-results/${c.r}`,
        as: 'adminA',
        body: { class_name: '7', merit_list: null },
        expect: 200,
        check: (b) => expect(b.data).toMatchObject({ class_name: '7', merit_list: null }),
      },
      {
        method: 'delete',
        path: (c) => `/api/admission-results/${c.r}`,
        as: 'adminB',
        host: 'b',
        expect: 404,
      },
      { method: 'delete', path: (c) => `/api/admission-results/${c.r}`, as: 'adminA', expect: 200 },
      { method: 'delete', path: (c) => `/api/admission-results/${c.r}`, as: 'adminA', expect: 404 },
    ]);
    // replacing merit_list with null removed the uploaded object
    expect(sideEffects.some((l) => l.startsWith('S3 DELETE'))).toBe(true);
  });
});
