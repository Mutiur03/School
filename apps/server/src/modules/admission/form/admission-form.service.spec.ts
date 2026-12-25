import { jest } from '@jest/globals';
import type Redis from 'ioredis';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;
const deleteFromR2IfPresent = jest.fn<Fn>();
const getUploadUrl = jest.fn<(...a: any[]) => Promise<string>>();
const headObjectInfo = jest.fn<Fn>();
const readObjectStart = jest.fn<Fn>();
const JPEG_START = Buffer.from([0xff, 0xd8, 0xff]);
jest.unstable_mockModule('@/config/env.js', () => ({ env: { R2_BUCKET_NAME: 'b' } }));
jest.unstable_mockModule('@/config/r2.js', () => ({
  getUploadUrl,
  headObjectInfo,
  readObjectStart,
  r2Client: { send: jest.fn<Fn>() },
}));
jest.unstable_mockModule('@/utils/r2Key.util.js', () => ({ deleteFromR2IfPresent }));
jest.unstable_mockModule('./admission-form-pdf.js', () => ({ formatQuota: (q: unknown) => q }));
const { AdmissionFormService } = await import('./admission-form.service.js');
const { PhotoKeysService } = await import('../../../common/photo-keys.service.js');

const form = { findFirst: jest.fn<Fn>(), findMany: jest.fn<Fn>(), create: jest.fn<Fn>() } as any;
form.update = jest.fn<Fn>();
form.delete = jest.fn<Fn>();
form.count = jest.fn<Fn>();
const db = {
  admission: { findUnique: jest.fn<Fn>() },
  admission_form: form,
  $transaction: jest.fn<Fn>(),
};
const issued = new Set<string>();
const photoKeys = new PhotoKeysService({
  set: async (k: string) => issued.add(k),
  getdel: async (k: string) => (issued.delete(k) ? '1' : null),
  exists: async (k: string) => (issued.has(k) ? 1 : 0),
} as unknown as Redis);
const svc = new AdmissionFormService(db as unknown as PrismaClient, photoKeys);
const NEW = '7/admission/2026/6/x/new.jpg';
const OLD = '7/admission/2026/6/x/old.jpg';

beforeEach(() => {
  jest.resetAllMocks();
  issued.clear();
  db.admission.findUnique.mockResolvedValue({ admission_year: 2026, admission_open: true });
  getUploadUrl.mockImplementation(async (key) => `https://r2/${key}`);
  headObjectInfo.mockResolvedValue({ size: 1000, type: 'image/jpeg' });
  readObjectStart.mockResolvedValue(JPEG_START);
  form.findFirst.mockResolvedValue(null);
  form.create.mockImplementation(async ({ data }: any) => ({
    id: 'u1',
    status: 'pending',
    ...data,
  }));
  form.update.mockImplementation(async ({ data }: any) => data);
});

describe('AdmissionFormService.create (public)', () => {
  it('stamps school_id, derives birth fields and defaults the year from the settings', async () => {
    const r = await svc.create(7, {
      birth_reg_no: '20141234567890123',
      birth_day: '05',
      birth_month: '03',
    });
    expect(form.create).toHaveBeenCalledWith({
      data: {
        birth_reg_no: '20141234567890123',
        birth_day: '05',
        birth_month: '03',
        birth_year: '2014',
        birth_date: '05/03/2014',
        admission_year: 2026,
        photo_path: null,
        school_id: 7,
      },
    });
    expect(r).toMatchObject({ id: 'u1', status: 'pending' });
  });

  it('duplicate user id / birth reg no in the school → 400 listing the fields', async () => {
    form.findFirst.mockResolvedValue({ id: 'other' });
    const err: any = await svc
      .create(7, { admission_user_id: 'U1', birth_reg_no: '20141234567890123' })
      .catch((e) => e);
    expect(err.getStatus()).toBe(400);
    expect((err.getResponse() as any).errors.map((d: any) => d.field)).toEqual([
      'admissionUserId',
      'birthRegNo',
    ]);
    expect(form.findFirst).toHaveBeenCalledWith({
      where: { school_id: 7, admission_user_id: 'U1' },
      select: { id: true },
    });
    expect(form.create).not.toHaveBeenCalled();
  });

  it('accepts only a photo key that was issued for upload, once', async () => {
    for (const photo_path of [
      '8/admission/a.jpg',
      '7/notices/1-exam.pdf',
      '7/gallery/a.jpg',
      OLD,
    ]) {
      await expect(svc.create(7, { photo_path })).rejects.toMatchObject({ status: 403 });
    }
    expect(form.create).not.toHaveBeenCalled();

    const { key } = await svc.getPhotoUploadUrl(7, {
      filename: 'a.jpg',
      filetype: 'image/jpeg',
      filesize: 1000,
    });
    await svc.create(7, { photo_path: key });
    expect(form.create.mock.calls[0][0].data.photo_path).toBe(key);
    await expect(svc.create(7, { photo_path: key })).rejects.toMatchObject({ status: 403 });
  });

  it('a duplicate form does not use the photo key up', async () => {
    await photoKeys.issue(NEW);
    form.findFirst.mockResolvedValueOnce({ id: 'other' });
    await expect(svc.create(7, { photo_path: NEW, admission_user_id: 'U1' })).rejects.toMatchObject(
      { status: 400 },
    );
    await svc.create(7, { photo_path: NEW, admission_user_id: 'U2' });
  });
});

describe('AdmissionFormService access rules', () => {
  it('findOne is a 404 outside the school', async () => {
    await expect(svc.findOne(7, 'u1')).rejects.toMatchObject({ status: 404 });
    expect(form.findFirst).toHaveBeenCalledWith({ where: { id: 'u1', school_id: 7 } });
  });

  it('a public applicant cannot edit once the form is approved; an admin can', async () => {
    form.findFirst.mockResolvedValue({ id: 'u1', status: 'approved', photo_path: null });
    await expect(svc.update(7, 'u1', {}, false)).rejects.toMatchObject({ status: 403 });
    await svc.update(7, 'u1', { student_name_en: 'A' }, true);
    expect(form.update).toHaveBeenCalledWith({
      where: { id: 'u1', school_id: 7 },
      data: expect.objectContaining({
        student_name_en: 'A',
        whatsapp_number: '',
        photo_path: null,
      }),
    });
  });

  it('a public applicant cannot edit while admission is closed; an admin can', async () => {
    db.admission.findUnique.mockResolvedValue({ admission_open: false });
    form.findFirst.mockResolvedValue({ id: 'u1', status: 'pending', photo_path: null });
    await expect(svc.update(7, 'u1', {}, false)).rejects.toMatchObject({ status: 403 });
    expect(form.update).not.toHaveBeenCalled();
    await svc.update(7, 'u1', {}, true);
    expect(form.update).toHaveBeenCalled();
  });

  it('lookup matches user id and a family phone within the school, returns only the id', async () => {
    const body = { admission_user_id: 'U1', phone: '01711111111' };
    await expect(svc.lookup(7, body)).rejects.toMatchObject({ status: 404 });
    form.findFirst.mockResolvedValue({ id: 'u1' });
    expect(await svc.lookup(7, body)).toEqual({ id: 'u1' });
    expect(form.findFirst).toHaveBeenLastCalledWith({
      where: {
        school_id: 7,
        admission_user_id: 'U1',
        OR: [
          { father_phone: '01711111111' },
          { mother_phone: '01711111111' },
          { guardian_phone: '01711111111' },
        ],
      },
      select: { id: true },
    });
  });

  it('update swaps the photo and removes the old object', async () => {
    form.findFirst.mockResolvedValueOnce({ id: 'u1', status: 'pending', photo_path: OLD });
    form.findFirst.mockResolvedValue(null);
    await photoKeys.issue(NEW);
    await svc.update(7, 'u1', { photo_path: NEW }, false);
    expect(deleteFromR2IfPresent).toHaveBeenCalledWith(OLD);
  });

  it('update keeps an unchanged photo and refuses a key that was not issued', async () => {
    form.findFirst.mockResolvedValue({ id: 'u1', status: 'pending', photo_path: OLD });
    await svc.update(7, 'u1', { photo_path: OLD }, false);
    await expect(
      svc.update(7, 'u1', { photo_path: '7/notices/1-exam.pdf' }, false),
    ).rejects.toMatchObject({ status: 403 });
    expect(deleteFromR2IfPresent).not.toHaveBeenCalled();
  });

  it('never deletes a file the form does not own', async () => {
    // Stored before keys were checked: a notice of the same school.
    form.findFirst.mockResolvedValueOnce({
      id: 'u1',
      status: 'pending',
      photo_path: '7/notices/1.pdf',
    });
    form.findFirst.mockResolvedValue(null);
    await photoKeys.issue(NEW);
    await svc.update(7, 'u1', { photo_path: NEW }, false);
    // Another form uses the same photo.
    form.findFirst.mockReset();
    form.findFirst.mockResolvedValueOnce({ id: 'u1', photo_path: OLD });
    form.findFirst.mockResolvedValueOnce({ id: 'u2' });
    await svc.remove(7, 'u1');
    expect(deleteFromR2IfPresent).not.toHaveBeenCalled();
  });

  it('status: public may only self-confirm pending → approved; admin may set any', async () => {
    form.findFirst.mockResolvedValue({ id: 'u1', status: 'pending' });
    await svc.setStatus(7, 'u1', { status: 'approved' }, false);
    await expect(svc.setStatus(7, 'u1', { status: 'pending' }, false)).rejects.toMatchObject({
      status: 403,
    });
    form.findFirst.mockResolvedValue({ id: 'u1', status: 'approved' });
    await expect(svc.setStatus(7, 'u1', { status: 'approved' }, false)).rejects.toMatchObject({
      status: 403,
    });
    await svc.setStatus(7, 'u1', { status: 'pending' }, true);
    expect(form.update).toHaveBeenLastCalledWith({
      where: { id: 'u1', school_id: 7 },
      data: { status: 'pending', pdf_path: null, pdf_generated_at: null },
    });
  });

  it('a new status, an edit or a delete drops the kept PDF; the same status keeps it', async () => {
    const KEPT = '7/admission-pdfs/u1-1.pdf';
    form.findFirst.mockResolvedValue({ id: 'u1', status: 'approved', pdf_path: KEPT });
    await svc.setStatus(7, 'u1', { status: 'approved' }, true);
    expect(form.update).toHaveBeenLastCalledWith({
      where: { id: 'u1', school_id: 7 },
      data: { status: 'approved' },
    });
    expect(deleteFromR2IfPresent).not.toHaveBeenCalled();
    await svc.setStatus(7, 'u1', { status: 'pending' }, true);
    await svc.update(7, 'u1', { student_name_en: 'A' }, true);
    expect(form.update).toHaveBeenLastCalledWith({
      where: { id: 'u1', school_id: 7 },
      data: expect.objectContaining({ pdf_path: null, pdf_generated_at: null }),
    });
    await svc.remove(7, 'u1');
    expect(deleteFromR2IfPresent).toHaveBeenCalledTimes(3);
    expect(deleteFromR2IfPresent).toHaveBeenCalledWith(KEPT);
    // A key outside the school's PDF folder is never deleted.
    deleteFromR2IfPresent.mockClear();
    form.findFirst.mockResolvedValue({ id: 'u1', status: 'approved', pdf_path: '8/x.pdf' });
    await svc.remove(7, 'u1');
    expect(deleteFromR2IfPresent).not.toHaveBeenCalled();
  });

  it('remove deletes the photo and the row by school', async () => {
    form.findFirst.mockResolvedValueOnce({ id: 'u1', photo_path: OLD });
    await svc.remove(7, 'u1');
    expect(deleteFromR2IfPresent).toHaveBeenCalledWith(OLD);
    expect(form.delete).toHaveBeenCalledWith({ where: { id: 'u1', school_id: 7 } });
  });
});

describe('AdmissionFormService.findAll', () => {
  it('unpaginated: filtered list scoped to the school', async () => {
    form.findMany.mockResolvedValue([]);
    await svc.findAll(7, { status: 'pending', class: '6', admission_year: '2026' });
    expect(form.findMany).toHaveBeenCalledWith({
      where: { school_id: 7, status: 'pending', admission_year: 2026, admission_class: '6' },
      orderBy: { created_at: 'desc' },
    });
  });

  it('paginated: counts ignore the status filter and meta is returned', async () => {
    form.count.mockReturnValue('count');
    form.findMany.mockReturnValue('rows');
    db.$transaction.mockResolvedValue([12, 5, 7, [{ id: 'a' }]]);
    const r = await svc.findAll(7, { page: '2', limit: '5', status: 'pending' });
    expect(form.count).toHaveBeenCalledWith({ where: { school_id: 7, status: 'approved' } });
    expect(r).toEqual({
      data: [{ id: 'a' }],
      meta: { total: 12, pending: 5, approved: 7, page: 2, limit: 5, totalPages: 3 },
    });
    expect(form.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 5, take: 5 }));
  });

  it('class sort is numeric ("10" after "6")', async () => {
    form.findMany.mockResolvedValue([{ admission_class: '10' }, { admission_class: '6' }]);
    const r: any = await svc.findAll(7, { sort: 'class', order: 'asc' });
    expect(r.map((x: any) => x.admission_class)).toEqual(['6', '10']);
  });
});

describe('AdmissionFormService photo upload url', () => {
  it('builds a sanitised key under the school prefix', async () => {
    const r = await svc.getPhotoUploadUrl(7, {
      filename: 'me.jpg',
      filetype: 'image/jpeg',
      filesize: 1234,
      year: 2026,
      admissionClass: 'Six A',
      listType: 'Selected',
      name: 'A/B',
      serialNo: '17',
    });
    expect(r.key).toMatch(/^7\/admission\/2026\/Six_A\/selected\/17_A_B-\d+-[0-9a-f-]{36}\.jpg$/);
    expect(getUploadUrl).toHaveBeenCalledWith(r.key, 'image/jpeg', 1234);
  });

  it('a year that is not a plain value cannot add folders to the key', async () => {
    const r = await svc.getPhotoUploadUrl(7, {
      filename: 'me.jpg',
      filetype: 'image/jpeg',
      filesize: 1234,
      year: '../../notices/x',
    });
    expect(r.key).toMatch(/^7\/admission\/_notices_x\/unknown_class\/unknown\/_-/);
  });

  it('two uploads never get the same key', async () => {
    const upload = { filename: 'a.jpg', filetype: 'image/jpeg', filesize: 10, serialNo: '1' };
    const a = await svc.getPhotoUploadUrl(7, upload);
    const b = await svc.getPhotoUploadUrl(7, upload);
    expect(a.key).not.toBe(b.key);
  });
});

describe('AdmissionFormService limits on the public routes', () => {
  const upload = { filename: 'a.jpg', filetype: 'image/jpeg', filesize: 10 };

  it('upload and submit are 403 while admission is closed or never set up', async () => {
    for (const settings of [{ admission_open: false }, null]) {
      db.admission.findUnique.mockResolvedValue(settings);
      await expect(svc.getPhotoUploadUrl(7, upload)).rejects.toMatchObject({ status: 403 });
      await expect(svc.create(7, {})).rejects.toMatchObject({ status: 403 });
    }
    expect(getUploadUrl).not.toHaveBeenCalled();
    expect(form.create).not.toHaveBeenCalled();
  });

  it.each([
    ['missing', null],
    ['empty', { size: 0, type: 'image/jpeg' }],
    ['too large', { size: 3 * 1024 * 1024, type: 'image/jpeg' }],
    ['not a JPG', { size: 10, type: 'text/html' }],
  ])('a %s upload is refused on submit', async (_name, info) => {
    headObjectInfo.mockResolvedValue(info);
    await photoKeys.issue('7/admission/a.jpg');
    await expect(svc.create(7, { photo_path: '7/admission/a.jpg' })).rejects.toMatchObject({
      status: 400,
    });
    expect(form.create).not.toHaveBeenCalled();
  });

  it('a file named .jpg whose bytes are not a JPG is refused on submit', async () => {
    readObjectStart.mockResolvedValue(Buffer.from('<ht'));
    await photoKeys.issue(NEW);
    await expect(svc.create(7, { photo_path: NEW })).rejects.toMatchObject({ status: 400 });
    expect(form.create).not.toHaveBeenCalled();
  });

  it('a failed save gives the photo key back, so the applicant can send the form again', async () => {
    await photoKeys.issue(NEW);
    form.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    await expect(svc.create(7, { photo_path: NEW })).rejects.toMatchObject({ code: 'P2002' });
    await svc.create(7, { photo_path: NEW });
    expect(form.create).toHaveBeenCalledTimes(2);
  });
});
