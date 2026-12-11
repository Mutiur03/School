import { ConflictException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import {
  APPLICATION_DOCUMENT_LABELS,
  type CertificateApplicationData,
} from '@school/shared-schemas';
import type { Prisma, PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../common/prisma.module.js';
import { CertificateApplicationPdfService } from './certificate-application-pdf.service.js';
import type { ListApplicationDto } from './dto/list-application.dto.js';
import type { ApplicationStatus } from './dto/update-application-status.dto.js';

/** The form fields, one column each. */
const FIELDS = {
  exam: true,
  passing_year: true,
  roll: true,
  registration_no: true,
  student_name_bn: true,
  father_name_bn: true,
  mother_name_bn: true,
  gender: true,
  applicant_relation: true,
  applicant_name_bn: true,
  address_district: true,
  address_upazila: true,
  address_post_office_bn: true,
  address_village_road_bn: true,
  mobile: true,
  applicant_id_type: true,
  applicant_id_no: true,
  documents: true,
} as const;
type Row = Prisma.certificate_applicationsGetPayload<{ select: typeof FIELDS }>;

/** Validated body → column values. */
const toRow = (d: CertificateApplicationData) => ({
  exam: d.exam,
  passing_year: d.passing_year,
  roll: d.roll,
  registration_no: d.registration_no,
  student_name_bn: d.student_name_bn,
  father_name_bn: d.father_name_bn,
  mother_name_bn: d.mother_name_bn,
  gender: d.gender ?? null,
  applicant_relation: d.applicant_relation,
  applicant_name_bn: 'applicant_name_bn' in d ? d.applicant_name_bn : null,
  address_district: d.address_district,
  address_upazila: d.address_upazila,
  address_post_office_bn: d.address_post_office_bn,
  address_village_road_bn: d.address_village_road_bn,
  mobile: d.mobile,
  applicant_id_type: d.applicant_id_type,
  applicant_id_no: d.applicant_id_no,
  documents: d.documents,
});

/** Column values → the form shape the API and PDF work with (empty optionals omitted). */
export const toData = ({ gender, applicant_name_bn, ...row }: Row) =>
  ({
    ...row,
    ...(gender && { gender }),
    ...(applicant_name_bn && { applicant_name_bn }),
  }) as CertificateApplicationData;

const withData = ({ id, status, ...row }: Row & { id: string; status: string }) => ({
  id,
  status,
  data: toData(row),
});

/** Save → edit until confirmed → self-confirm → PDF of the letter to the headmaster. */
@Injectable()
export class CertificateApplicationService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly pdf: CertificateApplicationPdfService,
  ) {}

  /**
   * Each document once per student (exam + year + roll): two applications at most (one per
   * document), or one if both were asked for together.
   * ponytail: check-then-write, two simultaneous submits can both pass; the admin deletes the extra.
   */
  private async assertNotApplied(
    schoolId: number,
    d: CertificateApplicationData,
    exceptId?: string,
  ) {
    const taken = await this.prisma.certificate_applications.findMany({
      where: {
        school_id: schoolId,
        exam: d.exam,
        passing_year: d.passing_year,
        roll: d.roll,
        documents: { hasSome: d.documents },
        ...(exceptId && { id: { not: exceptId } }),
      },
      select: { documents: true },
    });
    const docs = d.documents.filter((k) => taken.some((t) => t.documents.includes(k)));
    if (docs.length) {
      const names = docs.map((k) => APPLICATION_DOCUMENT_LABELS[k].en.toLowerCase()).join(' and ');
      throw new ConflictException(`This student has already applied for the ${names}`);
    }
  }

  async create(schoolId: number, data: CertificateApplicationData) {
    await this.assertNotApplied(schoolId, data);
    return withData(
      await this.prisma.certificate_applications.create({
        data: { school_id: schoolId, status: 'pending', ...toRow(data) },
        select: { id: true, status: true, ...FIELDS },
      }),
    );
  }

  /** UUID is the access key — used by the confirm/preview page. */
  async findOne(schoolId: number, id: string) {
    return withData(
      await this.prisma.certificate_applications.findUniqueOrThrow({
        where: { id, school_id: schoolId },
        select: { id: true, status: true, ...FIELDS },
      }),
    );
  }

  /** Replaces the form data. Locked once approved. */
  async update(schoolId: number, id: string, data: CertificateApplicationData) {
    const { status } = await this.prisma.certificate_applications.findUniqueOrThrow({
      where: { id, school_id: schoolId },
      select: { status: true },
    });
    if (status !== 'pending') throw new ForbiddenException('This form can no longer be edited');
    await this.assertNotApplied(schoolId, data, id);
    return withData(
      await this.prisma.certificate_applications.update({
        where: { id, school_id: schoolId },
        data: toRow(data),
        select: { id: true, status: true, ...FIELDS },
      }),
    );
  }

  /** Public may only self-confirm (pending → approved). Admin may set either status. */
  async updateStatus(
    schoolId: number,
    id: string,
    status: ApplicationStatus,
    { asAdmin = false }: { asAdmin?: boolean } = {},
  ) {
    const current = await this.prisma.certificate_applications.findUniqueOrThrow({
      where: { id, school_id: schoolId },
      select: { status: true },
    });
    if (!asAdmin && !(status === 'approved' && current.status === 'pending')) {
      throw new ForbiddenException('Unauthorized status change');
    }
    return withData(
      await this.prisma.certificate_applications.update({
        where: { id, school_id: schoolId },
        data: { status },
        select: { id: true, status: true, ...FIELDS },
      }),
    );
  }

  /** Admin: one filtered, sorted page of applications plus the totals the list header needs. */
  async findAllForAdmin(schoolId: number, q: ListApplicationDto) {
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    const page = Math.max(Number(q.page) || 1, 1);
    const dir = q.order ?? (q.sort ? 'asc' : 'desc');
    const sortBy = {
      name: { student_name_bn: dir },
      exam: { exam: dir },
      year: { passing_year: dir },
      mobile: { mobile: dir },
      updated: { updated_at: dir },
    }[q.sort ?? 'updated'];
    const name = q.name?.trim();
    const where = {
      school_id: schoolId,
      ...(name && {
        OR: [{ student_name_bn: { contains: name } }, { roll: { contains: name } }],
      }),
      ...(q.mobile && { mobile: { contains: q.mobile } }),
      ...(q.exam && { exam: { in: q.exam.split(',') } }),
      ...(q.year && { passing_year: { in: q.year.split(',').map(Number) } }),
      ...(q.status && { status: { in: q.status.split(',') } }),
    };
    const all = { school_id: schoolId };
    const [rows, total, totalAll, pendingCount, exams, years] = await Promise.all([
      this.prisma.certificate_applications.findMany({
        where,
        select: {
          id: true,
          status: true,
          ...FIELDS,
          created_at: true,
          updated_at: true,
        },
        orderBy: [sortBy, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.certificate_applications.count({ where }),
      this.prisma.certificate_applications.count({ where: all }),
      this.prisma.certificate_applications.count({ where: { ...all, status: 'pending' } }),
      this.prisma.certificate_applications.findMany({
        where: all,
        distinct: ['exam'],
        select: { exam: true },
      }),
      this.prisma.certificate_applications.findMany({
        where: all,
        distinct: ['passing_year'],
        select: { passing_year: true },
        orderBy: { passing_year: 'desc' },
      }),
    ]);
    return {
      items: rows.map(({ created_at, updated_at, ...row }) => ({
        ...withData(row),
        created_at,
        updated_at,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        totalAll,
        pendingCount,
        exams: exams.map((e) => e.exam),
        years: years.map((y) => y.passing_year),
      },
    };
  }

  /** Admin: deletes the application. */
  async remove(schoolId: number, id: string) {
    await this.prisma.certificate_applications.delete({ where: { id, school_id: schoolId } });
  }

  /** Pending: admin-only, stamped "PENDING". Approved: clean copy for everyone. */
  async generatePdf(schoolId: number, id: string, { asAdmin = false } = {}) {
    const { status, created_at, ...row } =
      await this.prisma.certificate_applications.findUniqueOrThrow({
        where: { id, school_id: schoolId },
        select: { status: true, created_at: true, ...FIELDS },
      });
    if (!asAdmin && status !== 'approved') {
      throw new ForbiddenException('Confirm the application before downloading the PDF');
    }
    const buffer = await this.pdf.generate(
      schoolId,
      toData(row),
      created_at,
      status !== 'approved',
    );
    return { buffer, name: `${row.exam}_${row.passing_year}_${row.roll}` };
  }
}
