import { prisma } from '../../config/prisma.js';
import { asSuperAdmin, httpTest } from '../../test/http-test.js';
import { class6FormBody } from './registration.fixture.js';

// HTTP contract for /api/registrations/:program and /api/registration-settings/:program.
// Lifecycle data lives in class 6, YEAR 2097 (distinct per http spec) and is removed in afterAll.
// Needs the seeded school's id for the photo key prefix (taken from the seeded admin).
const api = httpTest();
const YEAR = 2097;
let schoolId = 0;
const createdIds: string[] = [];

/** Set by `uploadPhoto`: the key the upload-url route issued, with a JPG stored behind it. */
let photo = 'not-uploaded.jpg';
const PHOTO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(97)]);
const uploadPhoto = async () => {
  const res = await api.call('POST', '/api/registrations/class-6/photo-upload-url', {
    body: {
      filename: 'me.jpg',
      filetype: 'image/jpeg',
      filesize: PHOTO.length,
      section: 'A',
      roll: '1',
      class6_year: YEAR,
    },
  });
  expect(res.status).toBe(200);
  photo = res.body.data.key;
  const put = await fetch(res.body.data.uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': 'image/jpeg' },
    body: PHOTO,
  });
  expect(put.status).toBe(200);
};
const form = (overrides: Record<string, unknown> = {}) =>
  class6FormBody({ photo, class6_year: YEAR, ...overrides });

beforeAll(async () => {
  await api.start();
  const admin = await asSuperAdmin(
    async () => await prisma.admin.findFirst({ where: { role: 'admin' } }),
  );
  schoolId = admin!.school_id as number;
});

afterAll(async () => {
  await asSuperAdmin(async () => {
    await prisma.student_registration_class6.deleteMany({
      where: { OR: [{ id: { in: createdIds } }, { class6_year: YEAR }] },
    });
    await prisma.class6_reg.deleteMany({ where: { class6_year: YEAR } });
  });
  await api.stop();
});

describe('guards and validation', () => {
  test.each([
    ['GET', '/api/registrations/class-6'],
    ['GET', '/api/registrations/class-6/export'],
    ['GET', '/api/registrations/class-6/export/photos'],
    ['DELETE', '/api/registrations/class-6/x'],
    ['PUT', '/api/registration-settings/class-6'],
    ['DELETE', '/api/registration-settings/class-6/notice'],
    ['POST', '/api/registration-settings/class-6/notice-upload-url'],
  ])('%s %s without token → 401', async (method, path) => {
    const { status, body } = await api.call(method, path, {
      body: method === 'GET' ? undefined : {},
    });
    expect(status).toBe(401);
    expect(body.success).toBe(false);
  });

  test('unknown program → 404 on every resource', async () => {
    for (const path of [
      '/api/registration-settings/class-7',
      '/api/registration-settings/class-7/years',
      '/api/registrations/class-7/anything',
    ]) {
      expect((await api.call('GET', path, { auth: true })).status).toBe(404);
    }
    expect((await api.call('POST', '/api/registrations/class-7', { body: {} })).status).toBe(404);
  });

  test('the old /api/reg paths are gone', async () => {
    expect((await api.call('GET', '/api/reg/class-6')).status).toBe(404);
    expect((await api.call('POST', '/api/reg/class-6/form', { body: {} })).status).toBe(404);
  });

  test('POST /registrations/class-6 validates the form → 400', async () => {
    const { status, body } = await api.call('POST', '/api/registrations/class-6', { body: {} });
    expect(status).toBe(400);
    expect(body.message).toBe('Validation failed');
  });

  test('lookup and photo-upload-url validate their bodies → 400', async () => {
    expect((await api.call('POST', '/api/registrations/class-6/lookup', { body: {} })).status).toBe(
      400,
    );
    expect(
      (
        await api.call('POST', '/api/registrations/class-6/photo-upload-url', {
          body: { filename: 'a.png', filetype: 'image/png', filesize: 10 },
        })
      ).status,
    ).toBe(400);
  });

  test('lookup with no match → 404', async () => {
    const { status } = await api.call('POST', '/api/registrations/class-6/lookup', {
      body: { year: String(YEAR), section: 'Z', roll: '999', phone: '01700000000' },
    });
    expect(status).toBe(404);
  });
});

describe('registration lifecycle (class 6)', () => {
  test('closed settings → 403, then open → create → view → edit → confirm → list → delete → 404', async () => {
    // no settings row for the year yet: defaults, closed
    const defaults = await api.call('GET', `/api/registration-settings/class-6?year=${YEAR}`);
    expect(defaults.status).toBe(200);
    expect(defaults.body.data).toMatchObject({ id: 0, class6_year: YEAR, reg_open: false });
    expect((await api.call('POST', '/api/registrations/class-6', { body: form() })).status).toBe(
      403,
    );

    const saved = await api.call('PUT', '/api/registration-settings/class-6', {
      auth: true,
      body: {
        class6_year: YEAR,
        reg_open: 'true',
        classmates_source: 'custom',
        sections: { A: { rolls: '1-10' } },
      },
    });
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject({
      class6_year: YEAR,
      reg_open: true,
      sections: { A: { rolls: '1-10' } },
    });
    const years = await api.call('GET', '/api/registration-settings/class-6/years');
    expect(years.body.data).toContain(YEAR);

    // A key nobody was given for upload is refused, whatever it points to.
    photo = `${schoolId}/registrations/class-6/photos/${YEAR}/A-01-1.jpg`;
    expect((await api.call('POST', '/api/registrations/class-6', { body: form() })).status).toBe(
      403,
    );
    await uploadPhoto();
    const created = await api.call('POST', '/api/registrations/class-6', { body: form() });
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;
    createdIds.push(id);
    expect(created.body.data).toMatchObject({ status: 'pending', class6_year: YEAR });

    // same birth reg no + section/roll → duplicate list for the form
    const dup = await api.call('POST', '/api/registrations/class-6', { body: form() });
    expect(dup.status).toBe(400);
    expect(dup.body.errors.map((e: any) => e.field).sort()).toEqual(['birthRegNo', 'rollSection']);

    // applicant paths need no login
    expect((await api.call('GET', `/api/registrations/class-6/${id}`)).body.data.id).toBe(id);
    const found = await api.call('POST', '/api/registrations/class-6/lookup', {
      body: { year: String(YEAR), section: 'A', roll: '1', phone: '01711111111' },
    });
    expect(found.body.data).toEqual({ id });

    const edited = await api.call('PUT', `/api/registrations/class-6/${id}`, {
      body: form({ student_name_en: 'Rahim Edited' }),
    });
    expect(edited.body.data.student_name_en).toBe('Rahim Edited');

    expect(
      (
        await api.call('PATCH', `/api/registrations/class-6/${id}/status`, {
          body: { status: 'approved' },
        })
      ).status,
    ).toBe(200);
    // approved: applicants can neither edit nor un-confirm
    expect(
      (await api.call('PUT', `/api/registrations/class-6/${id}`, { body: form() })).status,
    ).toBe(403);
    expect(
      (
        await api.call('PATCH', `/api/registrations/class-6/${id}/status`, {
          body: { status: 'pending' },
        })
      ).status,
    ).toBe(403);

    const list = await api.call(
      'GET',
      `/api/registrations/class-6?class6_year=${YEAR}&page=1&limit=10`,
      {
        auth: true,
      },
    );
    expect(list.body.data.meta).toMatchObject({ total: 1, approved: 1, pending: 0 });
    const plain = await api.call('GET', `/api/registrations/class-6?class6_year=${YEAR}`, {
      auth: true,
    });
    expect(Array.isArray(plain.body.data)).toBe(true);

    // admin may revert the status
    expect(
      (
        await api.call('PATCH', `/api/registrations/class-6/${id}/status`, {
          auth: true,
          body: { status: 'pending' },
        })
      ).status,
    ).toBe(200);

    expect(
      (await api.call('DELETE', `/api/registrations/class-6/${id}`, { auth: true })).status,
    ).toBe(200);
    expect((await api.call('GET', `/api/registrations/class-6/${id}`)).status).toBe(404);
  });

  test('a photo key from another school is rejected → 403', async () => {
    const res = await api.call('POST', '/api/registrations/class-6', {
      body: form({ photo: `${schoolId + 1}/x.jpg`, birth_reg_no: '20130000000000002', roll: '2' }),
    });
    expect(res.status).toBe(403);
  });
});
