import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { class6Program } from './programs/class-6.program.js';
import { class9Program } from './programs/class-9.program.js';

type Fn = (args: any) => Promise<any>;

const deleteFromR2 = jest.fn<Fn>();
const getUploadUrl = jest.fn<Fn>();
jest.unstable_mockModule('@/config/r2.js', () => ({
  deleteFromR2,
  getUploadUrl,
  uploadToR2: jest.fn(),
  getFileBuffer: jest.fn(),
  resolveR2FileBuffer: jest.fn(),
}));
const { RegistrationSettingsService } = await import('./registration-settings.service.js');

// Fake Prisma injected through the constructor: no DB, no tenant.
const class6Reg = {
  findFirst: jest.fn<Fn>(),
  findMany: jest.fn<Fn>(),
  upsert: jest.fn<Fn>(),
  update: jest.fn<Fn>(),
};
const sscReg = {
  findFirst: jest.fn<Fn>(),
  findMany: jest.fn<Fn>(),
  upsert: jest.fn<Fn>(),
  update: jest.fn<Fn>(),
};
const enrollments = { findMany: jest.fn<Fn>() };
const prisma = {
  class6_reg: class6Reg,
  ssc_reg: sscReg,
  student_enrollments: enrollments,
} as unknown as PrismaClient;
const service = new RegistrationSettingsService(prisma);

afterEach(() => jest.resetAllMocks());

describe('RegistrationSettingsService.upsert', () => {
  it('upserts by (school_id, year) with defaults filled in and the notice cleared', async () => {
    class6Reg.upsert.mockResolvedValue({ id: 1 });
    await service.upsert(7, class6Program, { class6_year: '2026', reg_open: 'true' });
    const data = {
      sections: {},
      class6_year: 2026,
      reg_open: true,
      attachment_instruction: 'Please attach all required documents',
      classmates: null,
      classmates_source: 'default',
      notice: null,
    };
    expect(class6Reg.upsert).toHaveBeenCalledWith({
      where: { school_id_class6_year: { school_id: 7, class6_year: 2026 } },
      update: data,
      create: { ...data, school_id: 7 },
    });
  });

  it('class 9 reads ssc_year (or class9_year) and upserts on school_id_ssc_year', async () => {
    sscReg.upsert.mockResolvedValue({ id: 1 });
    await service.upsert(7, class9Program, { class9_year: 2027, reg_open: false });
    expect(sscReg.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { school_id_ssc_year: { school_id: 7, ssc_year: 2027 } },
      }),
    );
  });

  it('rejects a missing year with the program-specific message', async () => {
    await expect(service.upsert(7, class9Program, {})).rejects.toThrow(
      'SSC year is required for Class 9 registration settings',
    );
    expect(sscReg.upsert).not.toHaveBeenCalled();
  });

  it('rejects a notice key from another school', async () => {
    await expect(
      service.upsert(7, class6Program, { class6_year: 2026, notice_key: '8/notices/x.pdf' }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('keeps an unchanged stored notice even without the school prefix', async () => {
    class6Reg.findFirst.mockResolvedValue({ notice: 'notices/legacy.pdf' });
    class6Reg.upsert.mockResolvedValue({ id: 1 });
    await service.upsert(7, class6Program, { class6_year: 2026, notice_key: 'notices/legacy.pdf' });
    expect(deleteFromR2).not.toHaveBeenCalled();
    expect(class6Reg.upsert.mock.calls[0]![0].update.notice).toBe('notices/legacy.pdf');
  });

  it('replaces the stored notice and deletes the old object', async () => {
    class6Reg.findFirst.mockResolvedValue({ notice: '7/old.pdf' });
    class6Reg.upsert.mockResolvedValue({ id: 1 });
    await service.upsert(7, class6Program, { class6_year: 2026, notice_key: '7/new.pdf' });
    expect(class6Reg.findFirst).toHaveBeenCalledWith({
      where: { school_id: 7, class6_year: 2026 },
    });
    expect(deleteFromR2).toHaveBeenCalledWith('7/old.pdf');
    expect(class6Reg.upsert.mock.calls[0]![0].update.notice).toBe('7/new.pdf');
  });
});

describe('RegistrationSettingsService.findOne', () => {
  it('without a year picks the open / latest row of the school', async () => {
    class6Reg.findFirst.mockResolvedValue({
      id: 3,
      class6_year: 2026,
      classmates: 'x',
      classmates_source: 'custom',
    });
    const row = await service.findOne(7, class6Program, {});
    expect(class6Reg.findFirst).toHaveBeenCalledWith({
      where: { school_id: 7 },
      orderBy: [{ reg_open: 'desc' }, { class6_year: 'desc' }, { id: 'desc' }],
    });
    expect(row).toMatchObject({ id: 3, classmates: 'x' });
  });

  it('accepts the generic ?year key', async () => {
    class6Reg.findFirst.mockResolvedValue({
      id: 3,
      class6_year: 2025,
      classmates_source: 'custom',
    });
    await service.findOne(7, class6Program, { year: '2025' });
    expect(class6Reg.findFirst).toHaveBeenCalledWith({
      where: { school_id: 7, class6_year: 2025 },
    });
  });

  it('returns the defaults (id 0) when nothing is configured, class 9 with its alias', async () => {
    sscReg.findFirst.mockResolvedValue(null);
    const row = await service.findOne(7, class9Program, { ssc_year: '2027' });
    expect(row).toMatchObject({
      id: 0,
      ssc_year: 2027,
      class9_year: 2027,
      reg_open: false,
      notice: null,
      classmates_source: 'default',
    });
  });

  it('default source lists enrolled students; class 9 maps SSC year to enrollment year - 2', async () => {
    sscReg.findFirst.mockResolvedValue({
      id: 1,
      ssc_year: 2027,
      classmates: null,
      classmates_source: 'default',
    });
    enrollments.findMany.mockResolvedValue([
      { section: 'A', roll: '007', student: { name: 'Ali' } },
      { section: '', roll: null, student: { name: 'Zed' } },
    ]);
    const row = await service.findOne(7, class9Program, {});
    expect(enrollments.findMany).toHaveBeenCalledWith({
      where: { school_id: 7, year: 2025, class: 9 },
      include: { student: { select: { name: true } } },
      orderBy: { student: { name: 'asc' } },
    });
    expect(row).toMatchObject({ classmates: 'Ali/A-7\nZed', ssc_year: 2027, class9_year: 2027 });
  });
});

describe('RegistrationSettingsService other', () => {
  it('years returns the last 3 distinct years of the school', async () => {
    class6Reg.findMany.mockResolvedValue([{ class6_year: 2026 }, { class6_year: 2025 }]);
    expect(await service.years(7, class6Program)).toEqual([2026, 2025]);
    expect(class6Reg.findMany).toHaveBeenCalledWith({
      where: { school_id: 7 },
      select: { class6_year: true },
      distinct: ['class6_year'],
      orderBy: { class6_year: 'desc' },
      take: 3,
    });
  });

  it('removeNotice deletes the object and nulls the column, scoped to the school', async () => {
    class6Reg.findFirst.mockResolvedValue({
      id: 3,
      class6_year: 2026,
      notice: '7/n.pdf',
      classmates_source: 'custom',
    });
    await service.removeNotice(7, class6Program, { class6_year: '2026' });
    expect(deleteFromR2).toHaveBeenCalledWith('7/n.pdf');
    expect(class6Reg.update).toHaveBeenCalledWith({
      where: { id: 3, school_id: 7 },
      data: { notice: null },
    });
  });

  it('removeNotice is 404 when there is no notice', async () => {
    class6Reg.findFirst.mockResolvedValue({ id: 3, notice: null, classmates_source: 'custom' });
    await expect(service.removeNotice(7, class6Program, {})).rejects.toMatchObject({ status: 404 });
  });

  it('noticeUploadUrl presigns under the school prefix with the program notice name', async () => {
    getUploadUrl.mockResolvedValue('https://r2/put');
    const out = await service.noticeUploadUrl(7, class6Program, {
      filename: 'n.pdf',
      filetype: 'application/pdf',
    });
    expect(out.uploadUrl).toBe('https://r2/put');
    expect(out.key).toMatch(/^7\/notices\/registrations\/notice-class-6-\d+\.pdf$/);
    expect(getUploadUrl).toHaveBeenCalledWith(out.key, 'application/pdf');
  });
});
