import path from 'path';
import archiver from 'archiver';
import * as XLSX from 'xlsx';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AdmissionFormData,
  type AdmissionFormStatusData,
  type AdmissionLookupData,
  type AdmissionPhotoUploadData,
} from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { getUploadUrl, r2Client } from '@/config/r2.js';
import { env } from '@/config/env.js';
import { deleteFromR2IfPresent } from '@/utils/r2Key.util.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { PhotoKeysService, uniquePhotoName } from '../../../common/photo-keys.service.js';
import { schoolKey } from '../admission-keys.js';
import { formatQuota } from './admission-form-pdf.js';
import type { AdmissionFormQueryDto } from './dto/admission-form-query.dto.js';

// Admin list column sorts (query `sort` key → column).
const SQL_SORT: Record<string, string> = {
  name: 'student_name_en',
  status: 'status',
  date: 'created_at',
};
// class/user id are VARCHAR numbers: sorted in JS with a numeric collator ("10" after "6").
const NUMERIC_SORT: Record<string, string> = {
  class: 'admission_class',
  userId: 'admission_user_id',
};
const NUMERIC_COLLATOR = new Intl.Collator('en', { numeric: true });

const EXPORT_COLUMNS = [
  'id',
  'student_name_bn',
  'student_nick_name_bn',
  'student_name_en',
  'birth_reg_no',
  'registration_no',
  'father_name_bn',
  'father_name_en',
  'father_nid',
  'father_phone',
  'mother_name_bn',
  'mother_name_en',
  'mother_nid',
  'mother_phone',
  'birth_date',
  'birth_year',
  'birth_month',
  'birth_day',
  'blood_group',
  'email',
  'religion',
  'present_district',
  'present_upazila',
  'present_post_office',
  'present_post_code',
  'present_village_road',
  'permanent_district',
  'permanent_upazila',
  'permanent_post_office',
  'permanent_post_code',
  'permanent_village_road',
  'guardian_name',
  'guardian_phone',
  'guardian_relation',
  'guardian_nid',
  'guardian_district',
  'guardian_upazila',
  'guardian_post_office',
  'guardian_post_code',
  'guardian_village_road',
  'prev_school_name',
  'prev_school_district',
  'prev_school_upazila',
  'section_in_prev_school',
  'roll_in_prev_school',
  'prev_school_passing_year',
  'father_profession',
  'mother_profession',
  'parent_income',
  'admission_class',
  'list_type',
  'admission_user_id',
  'serial_no',
  'qouta',
  'whatsapp_number',
  'photo_path',
  'status',
  'submission_date',
  'created_at',
  'updated_at',
];

/** Applicants' photos: `{schoolId}/admission/{year}/{class}/{list}/...`. */
const photoFolder = (schoolId: number) => schoolKey(schoolId, 'admission/');

const safeSegment = (v: unknown, fallback = '') =>
  String(v ?? fallback)
    .trim()
    .replace(/[^a-zA-Z0-9-_]+/g, '_')
    .slice(0, 40);

/** Birth date / year are derived from the birth registration number and the day/month parts. */
const withBirthFields = (
  body: Record<string, unknown>,
  { dropEmpty }: { dropEmpty: boolean },
): Record<string, unknown> => {
  const payload = { ...body };
  payload.birth_year = (payload.birth_reg_no as string | null | undefined)?.slice(0, 4);
  const parts = [payload.birth_day, payload.birth_month, payload.birth_year];
  payload.birth_date = (dropEmpty ? parts.filter(Boolean) : parts).join('/');
  return payload;
};

@Injectable()
export class AdmissionFormService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly photoKeys: PhotoKeysService,
  ) {}

  async findOne(schoolId: number, id: string) {
    const row = await this.prisma.admission_form.findFirst({ where: { id, school_id: schoolId } });
    if (!row) throw new NotFoundException('Form not found');
    return row;
  }

  /** Public: an applicant finds their own form again. Works while admission is closed too. */
  async lookup(schoolId: number, { admission_user_id, phone }: AdmissionLookupData) {
    const row = await this.prisma.admission_form.findFirst({
      where: {
        school_id: schoolId,
        admission_user_id,
        OR: [{ father_phone: phone }, { mother_phone: phone }, { guardian_phone: phone }],
      },
      select: { id: true },
    });
    if (!row) throw new NotFoundException('No admission form found for the given details');
    return { id: row.id };
  }

  /** Applicants may upload, submit and edit only while the school takes admissions. */
  private assertOpen(settings: { admission_open?: boolean | null } | null) {
    if (!settings?.admission_open) throw new ForbiddenException('Admission is currently closed');
  }

  private settings(schoolId: number) {
    return this.prisma.admission.findUnique({ where: { school_id: schoolId } });
  }

  async getPhotoUploadUrl(schoolId: number, data: AdmissionPhotoUploadData) {
    this.assertOpen(await this.settings(schoolId));
    const year = safeSegment(data.year || new Date().getFullYear());
    const listType = safeSegment(data.listType, 'unknown').toLowerCase();
    const cls = data.admissionClass ? safeSegment(data.admissionClass) : 'unknown_class';
    const file = `${safeSegment(data.serialNo)}_${safeSegment(data.name)}`;
    const key = schoolKey(
      schoolId,
      `admission/${year}/${cls}/${listType}/${uniquePhotoName(file, path.extname(data.filename))}`,
    );
    await this.photoKeys.issue(key);
    return { url: await getUploadUrl(key, data.filetype, data.filesize), key };
  }

  /** Public: an applicant submits the form. Status/school are never taken from the body. */
  async create(schoolId: number, body: AdmissionFormData) {
    const settings = await this.settings(schoolId);
    this.assertOpen(settings);
    const payload = withBirthFields(body, { dropEmpty: true });
    if (!payload.admission_year && settings?.admission_year) {
      payload.admission_year = settings.admission_year;
    }

    await this.assertNoDuplicates(schoolId, payload);
    const write = () =>
      this.prisma.admission_form.create({
        data: { ...payload, photo_path: body.photo_path || null, school_id: schoolId },
      });
    const row = body.photo_path
      ? await this.photoKeys.use(photoFolder(schoolId), body.photo_path, write)
      : await write();
    return { id: row.id, status: row.status, submissionDate: row.submission_date };
  }

  async findAll(schoolId: number, query: AdmissionFormQueryDto = {}) {
    const { page, limit } = query;
    const where = this.filters(schoolId, query);
    const dir = query.order === 'asc' ? 'asc' : 'desc';
    const sqlField = SQL_SORT[query.sort as string];
    const orderBy = sqlField
      ? [{ [sqlField]: dir }, { id: 'desc' as const }]
      : { created_at: 'desc' as const };
    const numericField = NUMERIC_SORT[query.sort as string];
    const sortNumeric = <T extends Record<string, any>>(rows: T[]) =>
      numericField
        ? rows.sort(
            (a, b) =>
              (dir === 'asc' ? 1 : -1) *
              NUMERIC_COLLATOR.compare(a[numericField] ?? '', b[numericField] ?? ''),
          )
        : rows;

    if (!page?.trim() && !limit?.trim()) {
      return sortNumeric(await this.prisma.admission_form.findMany({ where, orderBy }));
    }

    const pageNum = parseInt(page ?? '', 10);
    const limitNum = parseInt(limit ?? '', 10);
    const normalizedPage = pageNum > 0 ? pageNum : 1;
    const normalizedLimit = limitNum > 0 ? Math.min(limitNum, 200) : 50;
    const skip = (normalizedPage - 1) * normalizedLimit;

    // Stats ignore the status filter so the tabs keep their counts.
    const { status: _status, ...statsWhere } = where;
    const [total, pending, approved, forms] = await this.prisma.$transaction([
      this.prisma.admission_form.count({ where }),
      this.prisma.admission_form.count({ where: { ...statsWhere, status: 'pending' } }),
      this.prisma.admission_form.count({ where: { ...statsWhere, status: 'approved' } }),
      // Numeric sort needs every filtered row, then slices the page in JS.
      this.prisma.admission_form.findMany({
        where,
        orderBy,
        ...(numericField ? {} : { skip, take: normalizedLimit }),
      }),
    ]);
    return {
      data: numericField ? sortNumeric(forms).slice(skip, skip + normalizedLimit) : forms,
      meta: {
        total,
        pending,
        approved,
        page: normalizedPage,
        limit: normalizedLimit,
        totalPages: total === 0 ? 0 : Math.ceil(total / normalizedLimit),
      },
    };
  }

  /** Admin edits anything; a public applicant only a pending form while admission is open. */
  async update(schoolId: number, id: string, body: AdmissionFormData, isAdmin: boolean) {
    const existing = await this.findOne(schoolId, id);
    if (!isAdmin && existing.status !== 'pending') {
      throw new ForbiddenException('This form can no longer be edited');
    }
    if (!isAdmin) this.assertOpen(await this.settings(schoolId));

    const payload = withBirthFields(body, { dropEmpty: false });
    await this.assertNoDuplicates(schoolId, payload, id);

    // An unchanged photo keeps its key; a new one must be an upload made for this form.
    const photoPath = body.photo_path || existing.photo_path;
    const photoChanged = photoPath !== existing.photo_path;
    payload.whatsapp_number = (payload.whatsapp_number as string | null | undefined)?.trim() || '';

    const write = () =>
      this.prisma.admission_form.update({
        where: { id, school_id: schoolId },
        // A kept PDF no longer matches the edited form.
        data: { ...payload, photo_path: photoPath, pdf_path: null, pdf_generated_at: null },
      });
    const updated = photoChanged
      ? await this.photoKeys.use(photoFolder(schoolId), photoPath!, write)
      : await write();
    if (photoChanged) await this.deleteOwnPhoto(schoolId, id, existing.photo_path);
    await this.deleteKeptPdf(schoolId, existing.pdf_path);
    return updated;
  }

  /**
   * Delete a photo this form owned. A row stored before keys were checked can name any file of the
   * school, so a key outside the photo folder, or one another form also uses, is left alone.
   */
  private async deleteOwnPhoto(schoolId: number, id: string, key: string | null) {
    if (!key?.startsWith(photoFolder(schoolId))) return;
    const alsoUsed = await this.prisma.admission_form.findFirst({
      where: { school_id: schoolId, photo_path: key, id: { not: id } },
      select: { id: true },
    });
    if (!alsoUsed) await deleteFromR2IfPresent(key);
  }

  /** Admin sets any status; a public applicant may only self-confirm (pending → approved). */
  async setStatus(
    schoolId: number,
    id: string,
    { status }: AdmissionFormStatusData,
    isAdmin: boolean,
  ) {
    const existing = await this.findOne(schoolId, id);
    if (!isAdmin && !(status === 'approved' && existing.status === 'pending')) {
      throw new ForbiddenException('Unauthorized status change');
    }
    if (status === existing.status) {
      return this.prisma.admission_form.update({
        where: { id, school_id: schoolId },
        data: { status },
      });
    }
    // A new status drops the kept PDF; confirming keeps a fresh one (controller).
    const updated = await this.prisma.admission_form.update({
      where: { id, school_id: schoolId },
      data: { status, pdf_path: null, pdf_generated_at: null },
    });
    await this.deleteKeptPdf(schoolId, existing.pdf_path);
    return updated;
  }

  private async deleteKeptPdf(schoolId: number, key: string | null) {
    if (key?.startsWith(schoolKey(schoolId, 'admission-pdfs/'))) await deleteFromR2IfPresent(key);
  }

  async remove(schoolId: number, id: string) {
    const existing = await this.findOne(schoolId, id);
    await this.prisma.admission_form.delete({ where: { id, school_id: schoolId } });
    await this.deleteOwnPhoto(schoolId, id, existing.photo_path);
    await this.deleteKeptPdf(schoolId, existing.pdf_path);
  }

  async exportExcel(schoolId: number, query: AdmissionFormQueryDto) {
    const items = await this.prisma.admission_form.findMany({
      where: this.filters(schoolId, query),
      orderBy: { created_at: 'desc' },
      omit: { pdf_path: true, pdf_generated_at: true },
    });

    const columns = items.length > 0 ? Object.keys(items[0]!) : EXPORT_COLUMNS;
    const rows: unknown[][] = [columns];
    for (const item of items) {
      rows.push(
        columns.map((col) => {
          let val = (item as Record<string, unknown>)[col];
          if (col === 'qouta') val = formatQuota(val);
          if (val instanceof Date) return val.toISOString();
          return val === null || val === undefined ? '' : String(val);
        }),
      );
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const widths: number[] = [];
    for (const r of rows) {
      r.forEach((cell, i) => {
        widths[i] = Math.max(widths[i] || 10, (cell ? String(cell).length : 0) + 2);
      });
    }
    ws['!cols'] = widths.map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Admissions');
    return XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
  }

  /** Zip of the applicants' photos; the archive streams while the objects are fetched from R2. */
  async exportPhotosZip(schoolId: number, admissionYear?: string) {
    const year = admissionYear?.trim() ? Number(admissionYear) : NaN;
    const hasYear = Number.isFinite(year);
    const forms = await this.prisma.admission_form.findMany({
      where: {
        school_id: schoolId,
        photo_path: { not: null },
        ...(hasYear ? { admission_year: year } : {}),
      },
      select: { photo_path: true },
    });

    const archive = archiver('zip', { zlib: { level: 9 } });
    void this.appendPhotos(archive, forms).catch((err) => archive.destroy(err));
    return {
      archive,
      fileName: hasYear ? `admission_images_${year}.zip` : 'admission_images_all_years.zip',
    };
  }

  private async appendPhotos(
    archive: archiver.Archiver,
    forms: Array<{ photo_path: string | null }>,
  ) {
    for (const { photo_path } of forms) {
      if (!photo_path) continue;
      try {
        const res = await r2Client.send(
          new GetObjectCommand({ Bucket: env.R2_BUCKET_NAME, Key: photo_path }),
        );
        archive.append(res.Body as any, { name: photo_path });
      } catch (err) {
        console.warn(
          `Failed to export image ${photo_path}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }
    await archive.finalize();
  }

  private filters(schoolId: number, q: AdmissionFormQueryDto) {
    const where: Record<string, any> = { school_id: schoolId };
    if (q.status && q.status !== 'all') where.status = q.status;
    if (q.admission_year) where.admission_year = Number(q.admission_year);
    if (q.class) where.admission_class = q.class;
    const search = q.search?.trim();
    if (search) {
      const contains = { contains: search, mode: 'insensitive' as const };
      where.OR = [
        { student_name_en: contains },
        { student_name_bn: contains },
        { serial_no: contains },
        { admission_user_id: contains },
        { birth_reg_no: contains },
      ];
    }
    return where;
  }

  /** Same user id or birth registration number already submitted in this school → 400 with the list. */
  private async assertNoDuplicates(
    schoolId: number,
    data: Record<string, unknown>,
    excludeId?: string,
  ) {
    const checks = [
      { column: 'admission_user_id', field: 'admissionUserId', label: 'User ID' },
      { column: 'birth_reg_no', field: 'birthRegNo', label: 'Birth Registration number' },
    ] as const;
    const duplicates: Array<{ field: string; message: string }> = [];
    for (const { column, field, label } of checks) {
      if (!data[column]) continue;
      const hit = await this.prisma.admission_form.findFirst({
        where: {
          school_id: schoolId,
          [column]: data[column] as string,
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (hit) duplicates.push({ field, message: `A form with this ${label} already exists` });
    }
    if (duplicates.length)
      throw new BadRequestException({ message: 'Duplicate information found', errors: duplicates });
  }
}
