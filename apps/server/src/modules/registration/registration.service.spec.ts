import { jest } from '@jest/globals';
import type Redis from 'ioredis';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { class6Program } from './programs/class-6.program.js';
import { class9Program } from './programs/class-9.program.js';
import type { RegistrationPdfService } from './registration-pdf.service.js';

type Fn = (args: any) => Promise<any>;

const deleteFromR2 = jest.fn<Fn>();
const getUploadUrl = jest.fn<Fn>();
const getFileBuffer = jest.fn<Fn>();
const uploadToR2 = jest.fn<(...a: any[]) => Promise<any>>();
const headObjectInfo = jest.fn<Fn>();
const readObjectStart = jest.fn<Fn>();
jest.unstable_mockModule('@/config/r2.js', () => ({
  deleteFromR2,
  getUploadUrl,
  getFileBuffer,
  uploadToR2,
  headObjectInfo,
  readObjectStart,
  resolveR2FileBuffer: jest.fn(),
}));
const { RegistrationService } = await import('./registration.service.js');
const { PhotoKeysService } = await import('../../common/photo-keys.service.js');

// Fake Prisma injected through the constructor: no DB, no tenant, no Chrome.
const m = () => ({
  findFirst: jest.fn<Fn>(),
  findMany: jest.fn<Fn>(),
  count: jest.fn<Fn>(),
  create: jest.fn<Fn>(),
  update: jest.fn<Fn>(),
  delete: jest.fn<Fn>(),
});
const class6 = m();
const class6Reg = m();
const ssc = m();
const sscReg = m();
const transaction = jest.fn<(ops: any[]) => Promise<any>>();
const prisma = {
  student_registration_class6: class6,
  class6_reg: class6Reg,
  student_registration_ssc: ssc,
  ssc_reg: sscReg,
  $transaction: transaction,
} as unknown as PrismaClient;
const render = jest.fn<(...a: any[]) => Promise<any>>();
// School class list: classes 6-10 (every program's class is offered).
let offered = [6, 7, 8, 9, 10];
let classSections = ['A', 'B'];
const schoolClasses = {
  findAll: async () => offered.map((c) => ({ class: c, sections: classSections })),
};
const issued = new Set<string>();
const service = new RegistrationService(
  prisma,
  { render } as unknown as RegistrationPdfService,
  schoolClasses as any,
  new PhotoKeysService({
    set: async (k: string) => issued.add(k),
    getdel: async (k: string) => (issued.delete(k) ? '1' : null),
    exists: async (k: string) => (issued.has(k) ? 1 : 0),
  } as unknown as Redis),
);
const issue = (key: string) => issued.add(`photo_upload:${key}`);
const NEW = '7/registrations/class-6/photos/2026/new.jpg';
const OLD = '7/registrations/class-6/photos/2026/old.jpg';

const open = { id: 1, reg_open: true, class6_year: 2026 };
const form = {
  section: 'A',
  roll: '5',
  birth_reg_no: '20130000000000001',
  photo: '7/registrations/class-6/photos/2026/A-05-1.jpg',
  class6_year: 2026,
  same_as_permanent: true,
};

afterEach(() => jest.resetAllMocks());
// Every uploaded photo is a small JPG unless a test says otherwise.
beforeEach(() => {
  headObjectInfo.mockResolvedValue({ size: 1000, type: 'image/jpeg' });
  readObjectStart.mockResolvedValue(Buffer.from([0xff, 0xd8, 0xff]));
});

describe('create', () => {
  beforeEach(() => {
    class6Reg.findFirst.mockResolvedValue(open);
    class6.findFirst.mockResolvedValue(null);
    class6.create.mockImplementation(async ({ data }) => data);
    issued.clear();
    issue(form.photo);
  });

  it('creates a pending row for the school, stripping UI-only keys', async () => {
    await service.create(7, class6Program, { ...form });
    expect(class6Reg.findFirst).toHaveBeenCalledWith({
      where: { school_id: 7, class6_year: 2026 },
      orderBy: [{ reg_open: 'desc' }, { class6_year: 'desc' }, { id: 'desc' }],
      select: expect.objectContaining({ reg_open: true, class6_year: true }),
    });
    const { data } = class6.create.mock.calls[0]![0];
    expect(data).toMatchObject({ school_id: 7, status: 'pending', class6_year: 2026, roll: '5' });
    expect(data).not.toHaveProperty('same_as_permanent');
  });

  it('is 403 while registration is closed', async () => {
    class6Reg.findFirst.mockResolvedValue({ ...open, reg_open: false });
    await expect(service.create(7, class6Program, { ...form })).rejects.toMatchObject({
      status: 403,
    });
    expect(class6.create).not.toHaveBeenCalled();
  });

  it('is 400 without a photo and 403 for another school photo key', async () => {
    await expect(service.create(7, class6Program, { ...form, photo: '' })).rejects.toThrow(
      'Student photo is required',
    );
    await expect(
      service.create(7, class6Program, { ...form, photo: '8/x.jpg' }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it.each([
    ['missing', null, [0xff, 0xd8, 0xff]],
    ['too large', { size: 3 * 1024 * 1024, type: 'image/jpeg' }, [0xff, 0xd8, 0xff]],
    ['not a JPG by type', { size: 10, type: 'text/html' }, [0xff, 0xd8, 0xff]],
    ['not a JPG by its bytes', { size: 10, type: 'image/jpeg' }, [0x3c, 0x68, 0x74]],
  ])('a %s upload is refused and keeps its key', async (_name, info, start) => {
    headObjectInfo.mockResolvedValue(info);
    readObjectStart.mockResolvedValue(Buffer.from(start));
    await expect(service.create(7, class6Program, { ...form })).rejects.toMatchObject({
      status: 400,
    });
    expect(class6.create).not.toHaveBeenCalled();
    expect(issued.has(`photo_upload:${form.photo}`)).toBe(true);
  });

  it('a failed save gives the photo key back', async () => {
    class6.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    await expect(service.create(7, class6Program, { ...form })).rejects.toMatchObject({
      code: 'P2002',
    });
    await service.create(7, class6Program, { ...form });
    expect(class6.create).toHaveBeenCalledTimes(2);
  });

  it('accepts only a photo key that was issued for upload, once', async () => {
    for (const photo of [
      '7/notices/1-exam.pdf',
      '7/registrations/class-8/photos/2026/a.jpg',
      OLD,
    ]) {
      await expect(service.create(7, class6Program, { ...form, photo })).rejects.toMatchObject({
        status: 403,
      });
    }
    await service.create(7, class6Program, { ...form });
    await expect(service.create(7, class6Program, { ...form })).rejects.toMatchObject({
      status: 403,
    });
    expect(class6.create).toHaveBeenCalledTimes(1);
  });

  it('reports duplicates with the legacy errors list', async () => {
    class6.findFirst.mockResolvedValue({ id: 'x' });
    await expect(service.create(7, class6Program, { ...form })).rejects.toMatchObject({
      status: 400,
      response: {
        message: 'Duplicate information found',
        errors: [
          expect.objectContaining({ field: 'birthRegNo' }),
          expect.objectContaining({ field: 'rollSection' }),
        ],
      },
    });
    expect(class6.findFirst).toHaveBeenCalledWith({
      where: {
        school_id: 7,
        section: { equals: 'A', mode: 'insensitive' },
        roll: '5',
        class6_year: 2026,
      },
      select: { id: true, student_name_en: true },
    });
  });

  it("stores the school's spelling of the section and rejects unknown ones", async () => {
    await service.create(7, class6Program, { ...form, section: ' a ' });
    expect(class6.create.mock.calls[0]![0].data.section).toBe('A');
    for (const section of ['C', '']) {
      await expect(service.create(7, class6Program, { ...form, section })).rejects.toThrow(
        'Select a valid section',
      );
    }
  });

  it('a class without sections takes no section and still blocks a duplicate roll', async () => {
    classSections = [];
    try {
      await expect(service.create(7, class6Program, { ...form, section: 'A' })).rejects.toThrow(
        'This class has no sections',
      );
      class6.findFirst.mockResolvedValue({ id: 'x' });
      await expect(
        service.create(7, class6Program, { ...form, section: undefined }),
      ).rejects.toMatchObject({
        response: {
          errors: expect.arrayContaining([expect.objectContaining({ field: 'rollSection' })]),
        },
      });
      expect(class6.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ section: { equals: '', mode: 'insensitive' } }),
        }),
      );
    } finally {
      classSections = ['A', 'B'];
    }
  });

  it('class 9 stores a string ssc_batch and maps photo to photo_path', async () => {
    sscReg.findFirst.mockResolvedValue({ id: 1, reg_open: true, ssc_year: 2027 });
    ssc.findFirst.mockResolvedValue(null);
    ssc.create.mockImplementation(async ({ data }) => data);
    issue('7/registrations/class-9/photos/2027/p.jpg');
    await service.create(7, class9Program, {
      section: 'B',
      roll: '9',
      ssc_year: 2027,
      photo: '7/registrations/class-9/photos/2027/p.jpg',
    });
    const { data } = ssc.create.mock.calls[0]![0];
    expect(data).toMatchObject({
      school_id: 7,
      ssc_batch: '2027',
      photo_path: '7/registrations/class-9/photos/2027/p.jpg',
      status: 'pending',
    });
    expect(data).not.toHaveProperty('ssc_year');
    expect(data).not.toHaveProperty('photo');
  });
});

describe('findAll', () => {
  it('class 6 returns a plain list unless page/limit is sent', async () => {
    class6.findMany.mockResolvedValue([{ id: 'a' }]);
    const rows = await service.findAll(7, class6Program, { class6_year: '2026', status: 'all' });
    expect(class6.findMany).toHaveBeenCalledWith({
      where: { school_id: 7, class6_year: 2026 },
      orderBy: { created_at: 'desc' },
    });
    expect(rows).toEqual([{ id: 'a' }]);
  });

  it('class 9 always paginates (default 50) and maps photo_path to photo', async () => {
    transaction.mockResolvedValue([120, 5, 100, [{ id: 'a', photo_path: 'k' }]]);
    ssc.count.mockReturnValue('count' as any);
    ssc.findMany.mockReturnValue('rows' as any);
    const out = await service.findAll(7, class9Program, { ssc_year: '2027', status: 'pending' });
    expect(ssc.count).toHaveBeenNthCalledWith(1, {
      where: { school_id: 7, ssc_batch: '2027', status: 'pending' },
    });
    expect(ssc.count).toHaveBeenNthCalledWith(2, {
      where: { school_id: 7, ssc_batch: '2027', status: 'pending' },
    });
    expect(ssc.findMany).toHaveBeenCalledWith({
      where: { school_id: 7, ssc_batch: '2027', status: 'pending' },
      orderBy: { created_at: 'desc' },
      skip: 0,
      take: 50,
    });
    expect(out).toEqual({
      data: [{ id: 'a', photo_path: 'k', photo: 'k' }],
      meta: { total: 120, pending: 5, approved: 100, page: 1, limit: 50, totalPages: 3 },
    });
  });

  it('sorts by roll numerically in memory and pages the result', async () => {
    transaction.mockResolvedValue([3, 0, 0, [{ roll: '10' }, { roll: '2' }, { roll: '1' }]]);
    const out: any = await service.findAll(7, class6Program, {
      page: '1',
      limit: '2',
      sort: 'roll',
      order: 'asc',
    });
    expect(out.data.map((r: any) => r.roll)).toEqual(['1', '2']);
  });
});

describe('findOne / lookup', () => {
  it('findOne scopes by id and school_id, 404 when missing', async () => {
    class6.findFirst.mockResolvedValueOnce({ id: 'a' });
    await service.findOne(7, class6Program, 'a');
    expect(class6.findFirst).toHaveBeenCalledWith({ where: { id: 'a', school_id: 7 } });
    class6.findFirst.mockResolvedValueOnce(null);
    await expect(service.findOne(7, class6Program, 'b')).rejects.toMatchObject({ status: 404 });
  });

  it('lookup matches year + section + roll + any guardian phone within the school', async () => {
    class6.findFirst.mockResolvedValue({ id: 'a' });
    expect(
      await service.lookup(7, class6Program, {
        year: '2026',
        section: 'A',
        roll: '5',
        phone: '01711111111',
      }),
    ).toEqual({ id: 'a' });
    expect(class6.findFirst).toHaveBeenCalledWith({
      where: {
        school_id: 7,
        class6_year: 2026,
        section: { equals: 'A', mode: 'insensitive' },
        roll: '5',
        OR: [
          { father_phone: '01711111111' },
          { mother_phone: '01711111111' },
          { guardian_phone: '01711111111' },
        ],
      },
      select: { id: true },
    });
  });
});

describe('class not offered', () => {
  afterEach(() => {
    offered = [6, 7, 8, 9, 10];
  });

  it('create and lookup → 404 when the school has no class 6', async () => {
    offered = [1, 2, 3, 4, 5];
    await expect(service.create(7, class6Program, form)).rejects.toMatchObject({ status: 404 });
    await expect(
      service.lookup(7, class6Program, {
        year: '2026',
        section: 'A',
        roll: '5',
        phone: '01711111111',
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(class6.create).not.toHaveBeenCalled();
    expect(class6.findFirst).not.toHaveBeenCalled();
  });
});

describe('update / updateStatus / remove', () => {
  const existing = {
    id: 'a',
    status: 'approved',
    class6_year: 2026,
    photo: OLD,
    pdf_path: '7/old.pdf',
    pdf_settings_snapshot: null,
  };

  it('applicants cannot edit a non-pending form (403); admins can', async () => {
    class6.findFirst.mockResolvedValue(existing);
    await expect(service.update(7, class6Program, 'a', { ...form }, false)).rejects.toThrow(
      'This form can no longer be edited',
    );

    class6Reg.findFirst.mockResolvedValue(open);
    class6.findFirst.mockReset();
    class6.findFirst.mockResolvedValueOnce(existing).mockResolvedValue(null);
    class6.update.mockImplementation(async ({ data }) => data);
    issue(NEW);
    await service.update(7, class6Program, 'a', { ...form, photo: NEW }, true);
    expect(deleteFromR2).toHaveBeenCalledWith(OLD);
    expect(deleteFromR2).toHaveBeenCalledWith('7/old.pdf');
    expect(class6.update).toHaveBeenCalledWith({
      where: { id: 'a', school_id: 7 },
      data: expect.objectContaining({ photo: NEW, pdf_path: null, pdf_generated_at: null }),
    });
  });

  it('applicants may only self-confirm pending → approved', async () => {
    class6.findFirst.mockResolvedValue({ ...existing, status: 'pending' });
    await expect(service.updateStatus(7, class6Program, 'a', 'pending', false)).rejects.toThrow(
      'Unauthorized status change',
    );
  });

  it('approving freezes the settings snapshot of the registration year', async () => {
    class6.findFirst.mockResolvedValue({ ...existing, status: 'pending' });
    const snapshot = { id: 1, class6_year: 2026 };
    class6Reg.findFirst.mockResolvedValue(snapshot);
    class6.update.mockResolvedValue({});
    await service.updateStatus(7, class6Program, 'a', 'approved', false);
    expect(class6.update).toHaveBeenCalledWith({
      where: { id: 'a', school_id: 7 },
      data: { status: 'approved', pdf_settings_snapshot: snapshot },
    });
  });

  it('approving fails when the settings year does not match', async () => {
    class6.findFirst.mockResolvedValue({ ...existing, status: 'pending' });
    class6Reg.findFirst.mockResolvedValue({ id: 1, class6_year: 2025 });
    await expect(service.updateStatus(7, class6Program, 'a', 'approved', true)).rejects.toThrow(
      'Class 6 settings year (2025) does not match registration year (2026)',
    );
  });

  it('remove deletes photo + pdf objects and the row, scoped to the school', async () => {
    class6.findFirst.mockResolvedValueOnce(existing).mockResolvedValue(null);
    await service.remove(7, class6Program, 'a');
    expect(deleteFromR2).toHaveBeenCalledWith(OLD);
    expect(deleteFromR2).toHaveBeenCalledWith('7/old.pdf');
    expect(class6.delete).toHaveBeenCalledWith({ where: { id: 'a', school_id: 7 } });
  });
});

describe('photo ownership', () => {
  const row = { id: 'a', status: 'pending', class6_year: 2026, pdf_path: null };

  it('an edit cannot name a file that was not uploaded for this form', async () => {
    class6Reg.findFirst.mockResolvedValue(open);
    class6.findFirst.mockResolvedValueOnce({ ...row, photo: OLD }).mockResolvedValue(null);
    await expect(
      service.update(7, class6Program, 'a', { ...form, photo: '7/gallery/a.jpg' }, false),
    ).rejects.toMatchObject({ status: 403 });
    expect(deleteFromR2).not.toHaveBeenCalled();
    expect(class6.update).not.toHaveBeenCalled();
  });

  it('never deletes a file the registration does not own', async () => {
    // Stored before keys were checked: a notice of the same school.
    class6.findFirst.mockResolvedValueOnce({ ...row, photo: '7/notices/1.pdf' });
    await service.remove(7, class6Program, 'a');
    // Another registration uses the same photo.
    class6.findFirst
      .mockResolvedValueOnce({ ...row, photo: OLD })
      .mockResolvedValueOnce({ id: 'b' });
    await service.remove(7, class6Program, 'a');
    expect(deleteFromR2).not.toHaveBeenCalled();
  });
});

describe('photoUploadUrl', () => {
  it('class 6 keys photos as {section}-{roll}-{ts} under the school prefix', async () => {
    class6Reg.findFirst.mockResolvedValue(open);
    getUploadUrl.mockResolvedValue('u');
    const out = await service.photoUploadUrl(7, class6Program, {
      filename: 'me.jpg',
      filetype: 'image/jpeg',
      section: 'a',
      roll: '5',
      class6_year: 2026,
    });
    expect(out.key).toMatch(
      /^7\/registrations\/class-6\/photos\/2026\/A-05-\d+-[0-9a-f-]{36}\.jpg$/,
    );
  });

  it('a section or roll cannot add folders to the key', async () => {
    class6Reg.findFirst.mockResolvedValue(open);
    getUploadUrl.mockResolvedValue('u');
    const out = await service.photoUploadUrl(7, class6Program, {
      filename: 'me.jpg',
      filetype: 'image/jpeg',
      section: '../../x',
      roll: '5/..',
      class6_year: 2026,
    });
    expect(out.key).toMatch(/^7\/registrations\/class-6\/photos\/2026\/[^/]+\.jpg$/);
  });

  it('class 9 keys photos as photo-{ts}', async () => {
    sscReg.findFirst.mockResolvedValue({ id: 1, reg_open: true, ssc_year: 2027 });
    getUploadUrl.mockResolvedValue('u');
    const out = await service.photoUploadUrl(7, class9Program, {
      filename: 'me.jpg',
      filetype: 'image/jpeg',
      ssc_year: 2027,
    });
    expect(out.key).toMatch(
      /^7\/registrations\/class-9\/photos\/2027\/photo-\d+-[0-9a-f-]{36}\.jpg$/,
    );
  });

  it('is 403 when closed', async () => {
    class6Reg.findFirst.mockResolvedValue(null);
    await expect(
      service.photoUploadUrl(7, class6Program, { filename: 'a.jpg', filetype: 'image/jpeg' }),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe('downloadPdf', () => {
  const approved = {
    id: 'a',
    status: 'approved',
    class6_year: 2026,
    student_name_en: 'Rahim',
    pdf_settings_snapshot: { class6_year: 2026 },
    pdf_path: null,
  };

  it('serves the stored PDF for an approved, frozen registration', async () => {
    class6.findFirst.mockResolvedValue({ ...approved, pdf_path: '7/p.pdf' });
    getFileBuffer.mockResolvedValue(Buffer.from('pdf'));
    const out = await service.downloadPdf(7, class6Program, 'a', 'stored-inline');
    expect(out).toEqual({
      pdfBuffer: Buffer.from('pdf'),
      studentName: 'Rahim',
      isInlinePreview: true,
    });
    expect(render).not.toHaveBeenCalled();
  });

  it('renders once from the snapshot and stores the PDF', async () => {
    class6.findFirst.mockResolvedValue(approved);
    render.mockResolvedValue({ pdfBuffer: Buffer.from('new') });
    const out = await service.downloadPdf(7, class6Program, 'a');
    expect(render).toHaveBeenCalledWith(
      7,
      class6Program,
      approved,
      approved.pdf_settings_snapshot,
      {
        isHtmlPreview: false,
      },
    );
    const key = uploadToR2.mock.calls[0]![0] as string;
    expect(key).toMatch(/^7\/registrations\/class-6\/pdfs\/2026\/a-\d+\.pdf$/);
    expect(class6.update).toHaveBeenCalledWith({
      where: { id: 'a', school_id: 7 },
      data: { pdf_path: key, pdf_generated_at: expect.any(Date) },
    });
    expect(out).toMatchObject({ studentName: 'Rahim' });
  });

  it('live preview uses current settings and stores nothing', async () => {
    class6.findFirst.mockResolvedValue(approved);
    class6Reg.findFirst.mockResolvedValue({ id: 1, class6_year: 2026 });
    render.mockResolvedValue({ pdfBuffer: Buffer.from('live') });
    await service.downloadPdf(7, class6Program, 'a', '1');
    expect(class6Reg.findFirst).toHaveBeenCalled();
    expect(uploadToR2).not.toHaveBeenCalled();
  });

  it('html preview returns the html untouched', async () => {
    class6.findFirst.mockResolvedValue(approved);
    class6Reg.findFirst.mockResolvedValue({ id: 1, class6_year: 2026 });
    render.mockResolvedValue({ html: '<p/>' });
    expect(await service.downloadPdf(7, class6Program, 'a', 'html')).toEqual({ html: '<p/>' });
  });
});
