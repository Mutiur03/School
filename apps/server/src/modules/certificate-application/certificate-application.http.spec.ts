import { denied, describeHttp, run, setupWorld, teardownWorld } from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';

const BASE = '/api/certificate-applications';
const ADMIN = '/api/admin/certificate-applications';
const ZERO = '00000000-0000-4000-8000-000000000000';
const body = {
  exam: 'SSC',
  passing_year: 2022,
  roll: '123456',
  registration_no: '1234567890',
  student_name_bn: 'আতাউর রহমান',
  father_name_bn: 'মকবুল হোসেন',
  mother_name_bn: 'রাবেয়া খাতুন',
  gender: 'Male',
  applicant_relation: 'father',
  address_district: 'Joypurhat',
  address_upazila: 'Panchbibi',
  address_post_office_bn: 'পাঁচবিবি',
  address_village_road_bn: 'পাটাবুকা',
  mobile: '01712345670',
  applicant_id_type: 'birth_reg',
  applicant_id_no: '19901234567890120',
  documents: ['transcript', 'certificate'],
};

describeHttp('certificate-applications (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    // Rows go with the test schools (ON DELETE CASCADE).
    await teardownWorld(w);
  });

  test('roles: admin routes are admin only', async () => {
    await run(w, [
      ...denied('get', ADMIN),
      ...denied('patch', `${ADMIN}/${ZERO}/status`, ['adminA'], { status: 'approved' }),
      ...denied('delete', `${ADMIN}/${ZERO}`),
    ]);
  });

  test('validation: documents required, board exams only, bad ids, no search', async () => {
    await run(w, [
      { method: 'post', path: BASE, body: { ...body, documents: [] }, expect: 400 },
      { method: 'post', path: BASE, body: { ...body, documents: ['x'] }, expect: 400 },
      { method: 'post', path: BASE, body: { ...body, documents: ['mark_sheet'] }, expect: 400 },
      { method: 'post', path: BASE, body: { ...body, exam: '6' }, expect: 400 },
      { method: 'post', path: BASE, body: { ...body, applicant_id_no: '1234567890' }, expect: 400 },
      { method: 'post', path: BASE, body: {}, expect: 400 },
      { method: 'get', path: `${BASE}/not-a-uuid`, expect: 400 },
      { method: 'get', path: `${BASE}?mobile=01712345670`, expect: 404 },
      { method: 'get', path: `${BASE}/${ZERO}`, expect: 404 },
    ]);
  });

  test('lifecycle: create → duplicate → edit → other document → confirm → locked → admin list/unlock → delete → 404', async () => {
    await run(w, [
      {
        method: 'post',
        path: BASE,
        body,
        expect: 201,
        save: (b, c) => (c.id = b.data.id),
        check: (b) =>
          expect(b.data).toMatchObject({ status: 'pending', data: { documents: body.documents } }),
      },
      { method: 'post', path: BASE, body, expect: 409 },
      { method: 'get', path: (c) => `${BASE}/${c.id}`, host: 'b', expect: 404 },
      {
        method: 'patch',
        path: (c) => `${BASE}/${c.id}`,
        body: { ...body, documents: ['certificate'] },
        expect: 200,
        check: (b) => expect(b.data.data.documents).toEqual(['certificate']),
      },
      // One application per document: the transcript may still be applied for, once.
      { method: 'post', path: BASE, body: { ...body, documents: ['transcript'] }, expect: 201 },
      { method: 'post', path: BASE, body: { ...body, documents: ['transcript'] }, expect: 409 },
      { method: 'post', path: BASE, body: { ...body, documents: ['certificate'] }, expect: 409 },
      { method: 'get', path: (c) => `${BASE}/${c.id}/pdf`, expect: 403 },
      {
        method: 'patch',
        path: (c) => `${BASE}/${c.id}/status`,
        body: { status: 'approved' },
        expect: 200,
      },
      { method: 'patch', path: (c) => `${BASE}/${c.id}`, body, expect: 403 },
      {
        method: 'patch',
        path: (c) => `${BASE}/${c.id}/status`,
        body: { status: 'pending' },
        expect: 403,
      },
      {
        method: 'get',
        path: ADMIN,
        as: 'adminA',
        expect: 200,
        check: (b, c) => {
          expect(b.data.items.find((r: any) => r.id === c.id)).toMatchObject({
            status: 'approved',
            data: { documents: ['certificate'] },
          });
        },
      },
      {
        method: 'get',
        path: ADMIN,
        as: 'adminB',
        host: 'b',
        expect: 200,
        check: (b) => expect(b.data.meta.totalAll).toBe(0),
      },
      { method: 'get', path: (c) => `${ADMIN}/${c.id}/revisions`, as: 'adminA', expect: 404 },
      {
        method: 'patch',
        path: (c) => `${ADMIN}/${c.id}/status`,
        as: 'adminA',
        body: { status: 'pending' },
        expect: 200,
      },
      { method: 'delete', path: (c) => `${ADMIN}/${c.id}`, as: 'adminB', host: 'b', expect: 404 },
      { method: 'delete', path: (c) => `${ADMIN}/${c.id}`, as: 'adminA', expect: 200 },
      { method: 'get', path: (c) => `${BASE}/${c.id}`, expect: 404 },
    ]);
  });
});
