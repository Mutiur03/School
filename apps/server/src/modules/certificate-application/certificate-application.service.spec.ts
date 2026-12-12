import { jest } from '@jest/globals';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { CertificateApplicationData } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import type { CertificateApplicationPdfService } from './certificate-application-pdf.service.js';
import { applicationContent, renderApplicationPdf } from './certificate-application-pdf.service.js';
import { CertificateApplicationService } from './certificate-application.service.js';

type Fn = (args: any) => Promise<any>;

// Fake Prisma injected through the constructor: no DB, no tenant, no Chrome.
const create = jest.fn<Fn>();
const findMany = jest.fn<Fn>();
const findUniqueOrThrow = jest.fn<Fn>();
const update = jest.fn<Fn>();
const del = jest.fn<Fn>();
const generate = jest.fn<Fn>();
const prisma = {
  certificate_applications: { create, findMany, findUniqueOrThrow, update, delete: del },
} as unknown as PrismaClient;
const service = new CertificateApplicationService(prisma, {
  generate,
} as unknown as CertificateApplicationPdfService);

const ID = '4f1c6c7e-0a55-4a58-9d3e-1f0d9b6f2a11';
const app: CertificateApplicationData = {
  exam: 'SSC',
  passing_year: 2020,
  roll: '123456',
  registration_no: '1234567890',
  student_name_bn: 'আতাউর রহমান',
  father_name_bn: 'মকবুল হোসেন',
  mother_name_bn: 'রাবেয়া খাতুন',
  applicant_relation: 'father',
  address_district: 'Joypurhat',
  address_upazila: 'Panchbibi',
  address_post_office_bn: 'পাঁচবিবি',
  address_village_road_bn: 'পাটাবুকা',
  mobile: '01721747498',
  applicant_id_type: 'birth_reg',
  applicant_id_no: '19901234567890123',
  documents: ['transcript', 'certificate'],
};
/** As it comes back from Postgres: nulls for empty optionals. */
const row = { ...app, gender: null, applicant_name_bn: null };

afterEach(() => jest.resetAllMocks());

describe('CertificateApplicationService.create', () => {
  it('stores the row with school_id and pending status', async () => {
    findMany.mockResolvedValue([]);
    create.mockResolvedValue({ id: ID, status: 'pending', ...row });
    const out = await service.create(1, app);
    expect(create.mock.calls[0][0].data).toEqual({ school_id: 1, status: 'pending', ...row });
    expect(out).toEqual({ id: ID, status: 'pending', data: app });
  });

  it('checks the same student (exam + year + roll) for any of the asked documents', async () => {
    findMany.mockResolvedValue([]);
    create.mockResolvedValue({ id: ID, status: 'pending', ...row });
    await service.create(1, app);
    expect(findMany.mock.calls[0][0].where).toEqual({
      school_id: 1,
      exam: 'SSC',
      passing_year: 2020,
      roll: '123456',
      documents: { hasSome: ['transcript', 'certificate'] },
    });
  });

  it('second application for the other document is allowed', async () => {
    findMany.mockResolvedValue([]);
    create.mockResolvedValue({ id: ID, status: 'pending', ...row, documents: ['certificate'] });
    await service.create(1, { ...app, documents: ['certificate'] });
    expect(create).toHaveBeenCalled();
  });

  it('a document already applied for → 409, nothing saved', async () => {
    findMany.mockResolvedValue([{ documents: ['transcript'] }]);
    await expect(service.create(1, app)).rejects.toThrow(
      new ConflictException('This student has already applied for the academic transcript'),
    );
    expect(create).not.toHaveBeenCalled();
  });
});

describe('CertificateApplicationService.update', () => {
  it('replaces the row, scoped to the school', async () => {
    findUniqueOrThrow.mockResolvedValue({ status: 'pending' });
    findMany.mockResolvedValue([]);
    update.mockResolvedValue({ id: ID, status: 'pending', ...row, documents: ['certificate'] });
    await service.update(1, ID, { ...app, documents: ['certificate'] });
    expect(findUniqueOrThrow.mock.calls[0][0].where).toEqual({ id: ID, school_id: 1 });
    // Its own record does not count against it.
    expect(findMany.mock.calls[0][0].where.id).toEqual({ not: ID });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: ID, school_id: 1 },
        data: { ...row, documents: ['certificate'] },
      }),
    );
  });

  it('is locked once approved → 403', async () => {
    findUniqueOrThrow.mockResolvedValue({ status: 'approved' });
    await expect(service.update(1, ID, app)).rejects.toBeInstanceOf(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('CertificateApplicationService.updateStatus / generatePdf / remove', () => {
  it('public cannot unlock → 403', async () => {
    findUniqueOrThrow.mockResolvedValue({ status: 'approved' });
    await expect(service.updateStatus(1, ID, 'pending')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('public cannot download a pending PDF; admin gets it stamped', async () => {
    const created = new Date('2026-12-11T20:00:00Z');
    findUniqueOrThrow.mockResolvedValue({ status: 'pending', created_at: created, ...row });
    await expect(service.generatePdf(1, ID)).rejects.toBeInstanceOf(ForbiddenException);
    generate.mockResolvedValue(Buffer.from('pdf'));
    const out = await service.generatePdf(1, ID, { asAdmin: true });
    expect(generate).toHaveBeenCalledWith(1, app, created, true);
    expect(out.name).toBe('SSC_2020_123456');
  });

  it('deletes scoped to the school', async () => {
    await service.remove(1, ID);
    expect(del).toHaveBeenCalledWith({ where: { id: ID, school_id: 1 } });
  });
});

describe('applicationContent / renderApplicationPdf', () => {
  // 20:00 UTC on 11 Dec is already 12 Dec in Dhaka.
  const DAY = new Date('2026-12-11T20:00:00Z');
  const school = {
    name: 'Test School',
    nameBn: 'টেস্ট বিদ্যালয়',
    upazila: 'Panchbibi',
    district: 'Joypurhat',
    gender: 'Boys',
  };

  it('father applies: headmaster, school upazila/district, documents, student info, attachments', () => {
    const c = applicationContent(app, school, DAY);
    expect(c.date).toBe('১২/১২/২০২৬');
    expect(c.to).toEqual(['প্রধান শিক্ষক,', 'টেস্ট বিদ্যালয়,', 'পাঁচবিবি, জয়পুরহাট।']);
    expect(c.subject).toBe(
      'বিষয়: এসএসসি একাডেমিক ট্রান্সক্রিপ্ট/নম্বরপত্র ও সনদপত্র-এর জন্য আবেদন।',
    );
    expect(c.body).toContain('আমার ছেলের এসএসসি');
    expect(c.info).toContainEqual(['ছাত্রের নাম', 'আতাউর রহমান']);
    expect(c.info).toContainEqual(['রোল নম্বর', '১২৩৪৫৬']);
    expect(c.applicant).toBe('মকবুল হোসেন');
    expect(c.address[1]).toBe('পাঁচবিবি, জয়পুরহাট।');
    expect(c.address[3]).toBe('জন্মনিবন্ধন নং: ১৯৯০১২৩৪৫৬৭৮৯০১২৩');
    expect(c.attachments[0]).toBe('আবেদনকারীর জন্মনিবন্ধন সনদের ফটোকপি।');
    expect(c.attachments[3]).toBe('ছাত্রের এসএসসি প্রবেশপত্রের ফটোকপি।');
  });

  it('sister applies for a girl (girls school)', () => {
    const c = applicationContent(
      { ...app, applicant_relation: 'sister', applicant_name_bn: 'সালমা খাতুন' },
      { ...school, gender: 'Girls' },
      DAY,
    );
    expect(c.body).toContain('আমার বোনের এসএসসি');
    expect(c.info[0]).toEqual(['ছাত্রীর নাম', 'আতাউর রহমান']);
    expect(c.applicant).toBe('সালমা খাতুন');
  });

  it('NID: labelled and attached as NID', () => {
    const c = applicationContent(
      { ...app, applicant_id_type: 'nid', applicant_id_no: '1987381234' },
      school,
      DAY,
    );
    expect(c.address[3]).toBe('এনআইডি নং: ১৯৮৭৩৮১২৩৪');
    expect(c.attachments[0]).toBe('আবেদনকারীর এনআইডি কার্ডের ফটোকপি।');
  });

  it('nana: grandchild wording, own name', () => {
    const c = applicationContent(
      { ...app, applicant_relation: 'nana', applicant_name_bn: 'জামাল উদ্দিন' },
      school,
      DAY,
    );
    expect(c.body).toContain('আমার নাতির এসএসসি');
    expect(c.applicant).toBe('জামাল উদ্দিন');
  });

  it('self: student signs with own name', () => {
    const c = applicationContent({ ...app, applicant_relation: 'self' }, school, DAY);
    expect(c.body).toContain('বিনীত নিবেদন এই যে, আমার এসএসসি');
    expect(c.applicant).toBe('আতাউর রহমান');
  });

  it('renders a one-page PDF with the Bangla font embedded', async () => {
    for (const pending of [false, true]) {
      const pdf = await renderApplicationPdf(applicationContent(app, school, DAY), pending);
      const raw = pdf.toString('latin1');
      expect(raw.startsWith('%PDF')).toBe(true);
      expect(raw).toContain('SolaimanLipi');
      expect(raw.match(/\/Type \/Page\b/g)).toHaveLength(1);
    }
  });
});
