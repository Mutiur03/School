import path from 'path';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { removeInitialZeros } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { getUploadUrl } from '@/config/r2.js';
import { PRISMA } from '../../common/prisma.module.js';
import { pickYear, type RegistrationProgram } from './programs/registration-program.js';
import { assertTenantKey, deleteKeyIfPresent, tenantKey } from './registration-keys.js';

const DEFAULTS = {
  instruction_for_a: 'Please follow the instructions carefully',
  instruction_for_b: 'Please follow the instructions carefully',
  attachment_instruction: 'Please attach all required documents',
};

/** Per-year registration settings (open/closed, roll ranges, instructions, notice PDF) for any program. */
@Injectable()
export class RegistrationSettingsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  private table(program: RegistrationProgram) {
    return this.prisma[program.settingsModel] as any;
  }

  async upsert(schoolId: number, program: RegistrationProgram, data: any) {
    const { settings } = program;
    const year = pickYear(data, settings.bodyYearKeys);
    const resolvedYear = year ? parseInt(String(year), 10) : NaN;
    if (!Number.isInteger(resolvedYear)) {
      throw new BadRequestException(settings.yearRequiredMessage);
    }

    const updateData: any = {
      a_sec_roll: data.a_sec_roll || null,
      b_sec_roll: data.b_sec_roll || null,
      [program.settingsYearField]: resolvedYear,
      reg_open: data.reg_open === 'true' || data.reg_open === true,
      instruction_for_a: data.instruction_for_a || DEFAULTS.instruction_for_a,
      instruction_for_b: data.instruction_for_b || DEFAULTS.instruction_for_b,
      attachment_instruction: data.attachment_instruction || DEFAULTS.attachment_instruction,
      classmates: data.classmates || null,
      classmates_source: data.classmates_source || 'default',
      notice: null,
    };

    if (data.notice_key) {
      assertTenantKey(schoolId, data.notice_key);
      const existing = await this.table(program).findFirst({
        where: { school_id: schoolId, [program.settingsYearField]: resolvedYear },
      });
      if (existing?.notice && existing.notice !== data.notice_key) {
        await deleteKeyIfPresent(existing.notice);
      }
      updateData.notice = data.notice_key;
    }

    return this.table(program).upsert({
      where: {
        [`school_id_${program.settingsYearField}`]: {
          school_id: schoolId,
          [program.settingsYearField]: resolvedYear,
        },
      },
      update: updateData,
      create: { ...updateData, school_id: schoolId },
    });
  }

  /** Settings row for `?year` (any of the program's year keys), else the open/latest one; defaults when none exist. */
  async findOne(schoolId: number, program: RegistrationProgram, query: any = {}) {
    const { settings, settingsYearField } = program;
    const requestedYear = pickYear(query ?? {}, settings.queryYearKeys);
    const row = requestedYear
      ? await this.table(program).findFirst({
          where: { school_id: schoolId, [settingsYearField]: parseInt(String(requestedYear), 10) },
        })
      : await this.table(program).findFirst({
          where: { school_id: schoolId },
          orderBy: [{ reg_open: 'desc' }, { [settingsYearField]: 'desc' }, { id: 'desc' }],
        });

    if (!row) {
      const fallbackYear = requestedYear
        ? parseInt(String(requestedYear), 10)
        : new Date().getFullYear();
      const fallback: Record<string, unknown> = {
        id: 0,
        a_sec_roll: null,
        b_sec_roll: null,
        [settingsYearField]: fallbackYear,
        reg_open: false,
        ...DEFAULTS,
        notice: null,
        classmates: null,
        classmates_source: 'default',
      };
      for (const alias of settings.responseYearAliases ?? []) fallback[alias] = fallbackYear;
      return fallback;
    }

    const storedYear = row[settingsYearField] as number | null;
    const classmates = await this.resolveClassmates(
      schoolId,
      row.classmates,
      row.classmates_source,
      settings.enrollmentYearFromStored(storedYear),
      settings.studentClass,
    );

    const result: Record<string, unknown> = { ...row, classmates };
    for (const alias of settings.responseYearAliases ?? []) result[alias] = storedYear;
    return result;
  }

  /** Last 3 years (most recent first) that have settings configured. */
  async years(schoolId: number, program: RegistrationProgram) {
    const field = program.settingsYearField;
    const rows = await this.table(program).findMany({
      where: { school_id: schoolId },
      select: { [field]: true },
      distinct: [field],
      orderBy: { [field]: 'desc' },
      take: 3,
    });
    return rows.map((row: any) => row[field]).filter((y: unknown) => y != null);
  }

  async removeNotice(schoolId: number, program: RegistrationProgram, query: any = {}) {
    const row = await this.findOne(schoolId, program, query);
    if (!row?.id || !row.notice) throw new NotFoundException('No notice found to delete');
    await deleteKeyIfPresent(row.notice as string);
    await this.table(program).update({
      where: { id: row.id, school_id: schoolId },
      data: { notice: null },
    });
    return true;
  }

  async noticeUploadUrl(
    schoolId: number,
    program: RegistrationProgram,
    data: { filename: string; filetype: string },
  ) {
    const ext = path.extname(data.filename);
    const key = tenantKey(
      schoolId,
      `notices/registrations/${program.settings.noticeKeyPrefix}-${Date.now()}${ext}`,
    );
    return { uploadUrl: await getUploadUrl(key, data.filetype), key };
  }

  /** `default` source: classmates come from the enrollment list of the mapped year; otherwise the stored text. */
  private async resolveClassmates(
    schoolId: number,
    stored: string | null,
    source: string | null | undefined,
    enrollmentYear: number | null | undefined,
    studentClass: number,
  ): Promise<string | null> {
    if (source !== 'default' || !enrollmentYear) return stored;

    const enrollments = await this.prisma.student_enrollments.findMany({
      where: { school_id: schoolId, year: enrollmentYear, class: studentClass },
      include: { student: { select: { name: true } } },
      orderBy: { student: { name: 'asc' } },
    });

    return enrollments
      .map((en) => {
        const name = en.student.name;
        const section = en.section || '';
        const roll = en.roll ? removeInitialZeros(String(en.roll)) : '';
        return section && roll ? `${name}/${section}-${roll}` : name;
      })
      .join('\n');
  }
}
