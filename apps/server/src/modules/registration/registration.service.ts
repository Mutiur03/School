import path from 'path';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { getFileBuffer, getUploadUrl, uploadToR2 } from '@/config/r2.js';
import { SchoolClassesService } from '../school-classes/school-classes.service.js';
import { PhotoKeysService, uniquePhotoName } from '../../common/photo-keys.service.js';
import { PRISMA } from '../../common/prisma.module.js';
import {
  coerceYear,
  pickYear,
  registrationFilterWhere,
  type RegistrationProgram,
} from './programs/registration-program.js';
import { deleteKeyIfPresent, tenantKey } from './registration-keys.js';
import { RegistrationPdfService } from './registration-pdf.service.js';

/** One part of a storage key: only letters, digits, `.`, `_` and `-`, kept short. */
const keySegment = (v: unknown, fallback: string) =>
  String(v ?? '')
    .trim()
    .replace(/[^\w.-]/g, '')
    .slice(0, 20) || fallback;

/** Admin list `?sort=` keys → columns. */
const SORT_FIELDS: Record<string, string> = {
  name: 'student_name_en',
  section: 'section',
  status: 'status',
  date: 'created_at',
};

/** Applicants' photos: `{schoolId}/registrations/{class}/photos/{year}/...`. */
const photoFolder = (schoolId: number, program: RegistrationProgram) =>
  tenantKey(schoolId, `registrations/${program.r2ClassSlug}/photos/`);

const ROLL_COLLATOR = new Intl.Collator('en', { numeric: true });

const PDF_SETTINGS_BASE = {
  id: true,
  sections: true,
  notice: true,
  reg_open: true,
  attachment_instruction: true,
  school_id: true,
  classmates: true,
  classmates_source: true,
};

/** One registration flow for every program: the `RegistrationProgram` strategy supplies what differs. */
@Injectable()
export class RegistrationService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly pdf: RegistrationPdfService,
    private readonly schoolClasses: SchoolClassesService,
    private readonly photoKeys: PhotoKeysService,
  ) {}

  /**
   * Delete a photo this registration owned. A row stored before keys were checked can name any file
   * of the school, so a key outside the photo folder, or one another row also uses, is left alone.
   */
  private async deleteOwnPhoto(
    schoolId: number,
    program: RegistrationProgram,
    id: string,
    key: string | null | undefined,
  ) {
    if (!key?.startsWith(photoFolder(schoolId, program))) return;
    const alsoUsed = await this.students(program).findFirst({
      where: { school_id: schoolId, [program.photoField]: key, id: { not: id } },
      select: { id: true },
    });
    if (!alsoUsed) await deleteKeyIfPresent(key);
  }

  /** A board registration runs only in schools that have its class (e.g. class 8 for JSE). */
  private async assertOffered(schoolId: number, program: RegistrationProgram) {
    const classes = await this.schoolClasses.findAll(schoolId);
    const row = classes.find((c) => c.class === program.settings.studentClass);
    if (!row) throw new NotFoundException('This registration is not available for this school');
    return row;
  }

  /** The class's own spelling of `section`; '' when the class has no sections. */
  private async canonicalSection(schoolId: number, program: RegistrationProgram, section: unknown) {
    const { sections } = await this.assertOffered(schoolId, program);
    const want = String(section ?? '').trim();
    if (!sections.length) {
      if (want) throw new BadRequestException('This class has no sections');
      return '';
    }
    const hit = sections.find((s) => s.toUpperCase() === want.toUpperCase());
    if (!hit) throw new BadRequestException('Select a valid section');
    return hit;
  }

  private students(program: RegistrationProgram) {
    return this.prisma[program.studentModel] as any;
  }

  private settingsTable(program: RegistrationProgram) {
    return this.prisma[program.settingsModel] as any;
  }

  private async findOwned(schoolId: number, program: RegistrationProgram, id: string) {
    const registration = await this.students(program).findFirst({
      where: { id, school_id: schoolId },
    });
    if (!registration) throw new NotFoundException('Registration not found');
    return registration;
  }

  private outgoing(program: RegistrationProgram, row: any) {
    return program.mapOutgoing ? program.mapOutgoing(row) : row;
  }

  /** Newest open settings row, or the row of `year` when given. */
  private getSettingsSnapshot(
    schoolId: number,
    program: RegistrationProgram,
    year?: string | number | null,
  ) {
    const field = program.settingsYearField;
    const parsed = Number.isInteger(Number(year)) ? Number(year) : undefined;
    return this.settingsTable(program).findFirst({
      where: { school_id: schoolId, ...(parsed !== undefined ? { [field]: parsed } : {}) },
      orderBy: [{ reg_open: 'desc' }, { [field]: 'desc' }, { id: 'desc' }],
      select: { ...PDF_SETTINGS_BASE, [field]: true },
    });
  }

  private assertOpen(settings: { reg_open?: boolean | null } | null | undefined) {
    if (!settings?.reg_open) throw new ForbiddenException('Registration is currently closed');
  }

  private assertSettingsMatchYear(program: RegistrationProgram, registration: any, settings: any) {
    const regYear = registration[program.yearField];
    const setYear = settings?.[program.settingsYearField];
    const registrationYear = regYear != null ? String(regYear).trim() : '';
    const settingsYear = setYear != null ? String(setYear).trim() : '';

    if (!registrationYear) {
      throw new BadRequestException('Registration year is missing; cannot attach PDF settings');
    }
    if (!settingsYear) {
      throw new BadRequestException(`${program.label} registration settings year is missing`);
    }
    if (registrationYear !== settingsYear) {
      throw new BadRequestException(
        `${program.label} settings year (${settingsYear}) does not match registration year (${registrationYear})`,
      );
    }
  }

  /** Same birth reg no, or same section + roll, already registered for that year. Lookup failures never block a submit. */
  private async checkDuplicates(
    schoolId: number,
    program: RegistrationProgram,
    data: any,
    excludeId: string | null = null,
  ) {
    const duplicates = [];
    const yearVal = data?.[program.yearField];
    const yearWhere = { [program.yearField]: coerceYear(program, yearVal) };
    const notSelf = excludeId ? { id: { not: excludeId } } : {};
    try {
      if (data?.birth_reg_no && yearVal != null && yearVal !== '') {
        const existing = await this.students(program).findFirst({
          where: { school_id: schoolId, birth_reg_no: data.birth_reg_no, ...yearWhere, ...notSelf },
          select: { id: true, student_name_en: true },
        });
        if (existing) {
          duplicates.push({
            field: 'birthRegNo',
            message: `এই জন্ম নিবন্ধন নম্বর (Birth Reg No) দিয়ে ${yearVal} শিক্ষাবর্ষে ইতিমধ্যেই একটি নিবন্ধন বিদ্যমান`,
          });
        }
      }

      // '' is a real section value: a class without sections still has unique rolls.
      if (typeof data?.section === 'string' && data.roll && yearVal != null && yearVal !== '') {
        const existing = await this.students(program).findFirst({
          where: {
            school_id: schoolId,
            section: { equals: data.section, mode: 'insensitive' },
            roll: data.roll,
            ...yearWhere,
            ...notSelf,
          },
          select: { id: true, student_name_en: true },
        });
        if (existing) {
          duplicates.push({
            field: 'rollSection',
            message: `${yearVal} শিক্ষাবর্ষে ${data.section} শাখায় এই রোল নম্বর (${data.roll}) ইতিমধ্যেই নিবন্ধিত`,
          });
        }
      }
    } catch (err) {
      console.warn('checkDuplicates error:', err);
    }
    return duplicates;
  }

  /** Public submit: only while the year's settings are open. */
  async create(schoolId: number, program: RegistrationProgram, body: any) {
    const data = { ...body };
    data.section = await this.canonicalSection(schoolId, program, data.section);
    normalizeBirthDate(data);

    const requestedYear = pickYear(data, program.bodyYearKeys);
    const settings = await this.getSettingsSnapshot(schoolId, program, requestedYear as any);
    const resolvedYear = requestedYear ?? settings?.[program.settingsYearField];
    if (resolvedYear == null || resolvedYear === '') {
      throw new BadRequestException(program.yearRequiredMessage);
    }
    data[program.yearField] = coerceYear(program, resolvedYear);
    this.assertOpen(settings);

    if (!data.photo) throw new BadRequestException('Student photo is required');
    this.photoKeys.assertInFolder(photoFolder(schoolId, program), data.photo);

    const duplicates = await this.checkDuplicates(schoolId, program, data);
    if (duplicates.length > 0) {
      throw new BadRequestException({ message: 'Duplicate information found', errors: duplicates });
    }
    return this.photoKeys.use(photoFolder(schoolId, program), data.photo, () =>
      this.students(program).create({
        data: { ...program.mapIncoming(data), school_id: schoolId, status: 'pending' },
      }),
    );
  }

  async findAll(schoolId: number, program: RegistrationProgram, query: any) {
    const { search, page, limit } = query;
    const yearRaw = pickYear(query ?? {}, program.queryYearKeys);

    const shouldPaginate =
      program.alwaysPaginate ||
      (typeof page === 'string' && page.trim().length > 0) ||
      (typeof limit === 'string' && limit.trim().length > 0);

    const where = registrationFilterWhere(schoolId, program, query);
    if (search) {
      where.OR = [
        { student_name_en: { contains: search, mode: 'insensitive' } },
        { student_name_bn: { contains: search, mode: 'insensitive' } },
        { roll: { contains: search, mode: 'insensitive' } },
        { birth_reg_no: { contains: search, mode: 'insensitive' } },
      ];
    }

    const sortField = SORT_FIELDS[query.sort as string];
    const orderBy = sortField
      ? [{ [sortField]: query.order === 'asc' ? 'asc' : 'desc' }, { id: 'desc' }]
      : { created_at: 'desc' };
    // Roll is VARCHAR ("2" > "10" in SQL), so roll sort happens here with a numeric collator.
    // ponytail: loads the whole filtered year (a few hundred rows); move to SQL if that grows.
    const rollDir = query.sort === 'roll' ? (query.order === 'desc' ? -1 : 1) : 0;
    const sortByRoll = (rows: any[]) =>
      rows.sort((a, b) => rollDir * ROLL_COLLATOR.compare(a.roll ?? '', b.roll ?? ''));

    if (!shouldPaginate) {
      const rows = await this.students(program).findMany({ where, orderBy });
      return (rollDir ? sortByRoll(rows) : rows).map((r: any) => this.outgoing(program, r));
    }

    const defaultLimit = program.alwaysPaginate ? 50 : 20;
    const pageNum = parseInt(String(page ?? 1), 10);
    const limitNum = parseInt(String(limit ?? defaultLimit), 10);
    const normalizedPage = Number.isFinite(pageNum) && pageNum > 0 ? Math.floor(pageNum) : 1;
    const normalizedLimit =
      Number.isFinite(limitNum) && limitNum > 0
        ? Math.min(Math.floor(limitNum), 200)
        : defaultLimit;
    const skip = (normalizedPage - 1) * normalizedLimit;

    // pending/approved totals ignore the status filter (they feed the tabs).
    const statsWhere: any = { school_id: schoolId };
    if (yearRaw != null && yearRaw !== '')
      statsWhere[program.yearField] = coerceYear(program, yearRaw);
    if (query.section) statsWhere.section = query.section;
    if (search) statsWhere.OR = where.OR;

    const students = this.students(program);
    const [total, pending, approved, registrations] = await this.prisma.$transaction([
      students.count({ where }),
      students.count({ where: { ...statsWhere, status: 'pending' } }),
      students.count({ where: { ...statsWhere, status: 'approved' } }),
      students.findMany(
        rollDir ? { where, orderBy } : { where, orderBy, skip, take: normalizedLimit },
      ),
    ]);
    const pageRows = rollDir
      ? sortByRoll(registrations as any[]).slice(skip, skip + normalizedLimit)
      : (registrations as any[]);

    return {
      data: pageRows.map((r: any) => this.outgoing(program, r)),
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

  async findOne(schoolId: number, program: RegistrationProgram, id: string) {
    return this.outgoing(program, await this.findOwned(schoolId, program, id));
  }

  /** Public "check my registration": year + section + roll + a guardian phone → the record id. */
  async lookup(
    schoolId: number,
    program: RegistrationProgram,
    data: { year: string; section: string; roll: string; phone: string },
  ) {
    await this.assertOffered(schoolId, program);
    const registration = await this.students(program).findFirst({
      where: {
        school_id: schoolId,
        [program.yearField]: coerceYear(program, data.year),
        section: { equals: data.section, mode: 'insensitive' },
        roll: data.roll,
        OR: [
          { father_phone: data.phone },
          { mother_phone: data.phone },
          { guardian_phone: data.phone },
        ],
      },
      select: { id: true },
    });
    if (!registration) throw new NotFoundException('No registration found for the given details');
    return { id: registration.id };
  }

  /** Applicants may edit only while `pending`; admins always. */
  async update(
    schoolId: number,
    program: RegistrationProgram,
    id: string,
    body: any,
    isAdmin: boolean,
  ) {
    const data = { ...body };
    const existing = await this.findOwned(schoolId, program, id);
    if (!isAdmin && existing.status !== 'pending') {
      throw new ForbiddenException('This form can no longer be edited');
    }
    // Only a changed section is checked, so old records keep a section the school later removed.
    if (data.section !== undefined && String(data.section).trim() !== (existing.section ?? '')) {
      data.section = await this.canonicalSection(schoolId, program, data.section);
    }

    const requestedYear = pickYear(data, program.bodyYearKeys);
    this.assertOpen(
      await this.getSettingsSnapshot(
        schoolId,
        program,
        (requestedYear ?? existing[program.yearField]) as any,
      ),
    );
    if (requestedYear != null) data[program.yearField] = coerceYear(program, requestedYear);

    const duplicates = await this.checkDuplicates(
      schoolId,
      program,
      { ...data, [program.yearField]: data[program.yearField] ?? existing[program.yearField] },
      id,
    );
    if (duplicates.length > 0) {
      throw new BadRequestException('Duplicate information found', duplicates as any);
    }

    const existingPhoto = existing[program.photoField];
    if (!data.photo) data.photo = existingPhoto;
    // An unchanged photo keeps its key; a new one must be an upload made for this form.
    const photoChanged = Boolean(data.photo) && data.photo !== existingPhoto;
    if (data.birth_day && data.birth_month && data.birth_year) {
      data.birth_date = `${data.birth_day}/${data.birth_month}/${data.birth_year}`;
    }

    // A stored PDF no longer matches the edited data.
    await deleteKeyIfPresent(existing.pdf_path);

    const write = () =>
      this.students(program).update({
        where: { id, school_id: schoolId },
        data: { ...program.mapIncoming(data), pdf_path: null, pdf_generated_at: null },
      });
    const updated = photoChanged
      ? await this.photoKeys.use(photoFolder(schoolId, program), data.photo, write)
      : await write();
    if (photoChanged) await this.deleteOwnPhoto(schoolId, program, id, existingPhoto);
    return this.outgoing(program, updated);
  }

  /** Applicants may only self-confirm (pending → approved); admins may set any status. */
  async updateStatus(
    schoolId: number,
    program: RegistrationProgram,
    id: string,
    status: string,
    isAdmin: boolean,
  ) {
    const registration = await this.findOwned(schoolId, program, id);
    if (!isAdmin && !(status === 'approved' && registration.status === 'pending')) {
      throw new ForbiddenException('Unauthorized status change');
    }

    const data: any = { status };
    if (status === 'approved' && !registration.pdf_settings_snapshot) {
      // Freeze the settings the form was approved under, so its PDF never changes afterwards.
      const snapshot = await this.getSettingsSnapshot(
        schoolId,
        program,
        registration[program.yearField],
      );
      this.assertSettingsMatchYear(program, registration, snapshot);
      data.pdf_settings_snapshot = snapshot;
    }
    return this.students(program).update({ where: { id, school_id: schoolId }, data });
  }

  async remove(schoolId: number, program: RegistrationProgram, id: string) {
    const existing = await this.findOwned(schoolId, program, id);
    await this.students(program).delete({ where: { id, school_id: schoolId } });
    await this.deleteOwnPhoto(schoolId, program, id, existing[program.photoField]);
    await deleteKeyIfPresent(existing.pdf_path);
    return true;
  }

  /** Public presigned PUT for the applicant's photo (only while registration is open). */
  async photoUploadUrl(schoolId: number, program: RegistrationProgram, data: any) {
    const { filename, filetype, filesize, roll, section } = data;
    const requestedYear = pickYear(data, program.bodyYearKeys);
    const settings = await this.getSettingsSnapshot(schoolId, program, requestedYear as any);
    this.assertOpen(settings);

    const fallback =
      program.photoYearFallback === 'current' ? String(new Date().getFullYear()) : 'unknown';
    const year =
      String(requestedYear || settings?.[program.settingsYearField] || fallback)
        .trim()
        .replace(/[^\w.-]/g, '')
        .slice(0, 10) || fallback;

    const ext = path.extname(filename);
    const base = `registrations/${program.r2ClassSlug}/photos/${year}`;
    let file: string;
    if (program.photoKeyStyle === 'section-roll') {
      const safeSection = keySegment(section, 'X').toUpperCase();
      const safeRoll = keySegment(roll, '00').padStart(2, '0');
      file = uniquePhotoName(`${safeSection}-${safeRoll}`, ext);
    } else {
      file = uniquePhotoName('photo', ext);
    }
    const key = tenantKey(schoolId, `${base}/${file}`);
    await this.photoKeys.issue(key);
    return { uploadUrl: await getUploadUrl(key, filetype, filesize), key };
  }

  /**
   * PDF for one registration. Approved forms with a frozen settings snapshot are rendered once and
   * cached in R2; `preview=1|true|inline` re-renders live, `preview=html` returns the HTML.
   */
  async downloadPdf(
    schoolId: number,
    program: RegistrationProgram,
    id: string,
    previewParam: string = '',
  ) {
    const isLivePreview =
      previewParam === '1' || previewParam === 'true' || previewParam === 'inline';
    const isInlinePreview = isLivePreview || previewParam === 'stored-inline';
    const isHtmlPreview = previewParam === 'html';

    const registration = await this.findOwned(schoolId, program, id);
    const studentName = registration.student_name_en as string;

    const shouldUseFrozenPdf =
      !isLivePreview &&
      !isHtmlPreview &&
      Boolean(registration.pdf_settings_snapshot) &&
      String(registration.status || '')
        .trim()
        .toLowerCase() === 'approved';

    if (shouldUseFrozenPdf && registration.pdf_path) {
      const existingPdf = await getFileBuffer(registration.pdf_path);
      if (existingPdf) return { pdfBuffer: existingPdf, studentName, isInlinePreview };
    }

    const settings =
      shouldUseFrozenPdf && registration.pdf_settings_snapshot
        ? registration.pdf_settings_snapshot
        : await this.getSettingsSnapshot(schoolId, program, registration[program.yearField]);
    this.assertSettingsMatchYear(program, registration, settings);

    const rendered = await this.pdf.render(schoolId, program, registration, settings, {
      isHtmlPreview,
    });
    if ('html' in rendered) return rendered;

    if (shouldUseFrozenPdf) {
      const pdfKey = tenantKey(
        schoolId,
        `registrations/${program.r2ClassSlug}/pdfs/${registration[program.yearField] || 'unknown'}/${id}-${Date.now()}.pdf`,
      );
      await uploadToR2(pdfKey, rendered.pdfBuffer, 'application/pdf');
      await this.students(program).update({
        where: { id, school_id: schoolId },
        data: { pdf_path: pdfKey, pdf_generated_at: new Date() },
      });
    }

    return { pdfBuffer: rendered.pdfBuffer, studentName, isInlinePreview };
  }
}

/** `birth_day/month/year` ↔ `birth_date` ("d/m/yyyy") so both shapes are stored. */
function normalizeBirthDate(data: any) {
  if (data.birth_day && data.birth_month && data.birth_year) {
    data.birth_date = `${data.birth_day}/${data.birth_month}/${data.birth_year}`;
  } else if (data.birth_date && data.birth_date.includes('/')) {
    const [d, m, y] = data.birth_date.split('/');
    data.birth_day = d;
    data.birth_month = m;
    data.birth_year = y;
  }
}
