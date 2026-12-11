import path from 'path';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import archiver from 'archiver';
import * as XLSX from 'xlsx';
import { removeInitialZeros } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { getFileBuffer } from '@/config/r2.js';
import { PRISMA } from '../../common/prisma.module.js';
import { formatDateLong } from './programs/pdf-rows.js';
import {
  pickYear,
  registrationFilterWhere,
  type RegistrationProgram,
} from './programs/registration-program.js';

/** Admin downloads: the .xlsx (full sheet + "Student List" import sheet) and the photo .zip. */
@Injectable()
export class RegistrationExportService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  private students(program: RegistrationProgram) {
    return this.prisma[program.studentModel] as any;
  }

  async exportSheet(schoolId: number, program: RegistrationProgram, query: any) {
    const registrations = await this.students(program).findMany({
      where: registrationFilterWhere(schoolId, program, query),
      orderBy: [{ section: 'asc' }, { roll: 'asc' }],
    });

    const registrationsForExport = registrations.map((registration: any) => {
      const ordered: any = {};
      Object.entries(registration).forEach(([key, value]) => {
        ordered[key] = value;
        if (key === 'birth_date') ordered.birth_date_formatted = formatDateLong(value as string);
      });
      if (!Object.hasOwn(ordered, 'birth_date_formatted')) ordered.birth_date_formatted = '';
      return ordered;
    });

    const importExtra = program.buildImportExtra ?? (() => ({ group: '', has_stipend: 'No' }));
    const importFormatData = registrations.map((reg: any) => ({
      name: reg.student_name_en,
      father_name: reg.father_name_en,
      mother_name: reg.mother_name_en,
      father_phone: reg.father_phone,
      mother_phone: reg.mother_phone,
      village: reg.permanent_village_road,
      post_office: reg.permanent_post_office,
      upazila: reg.permanent_upazila,
      district: reg.permanent_district,
      dob: reg.birth_date,
      class: program.importClassNumber,
      roll: reg.roll ? removeInitialZeros(String(reg.roll)) : '',
      section: reg.section,
      ...importExtra(reg),
      religion: reg.religion,
    }));

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(registrationsForExport),
      'Registrations',
    );
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(importFormatData),
      'Student List',
    );
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  /** Zip stream of `{section}_{roll}.jpg` photos; filled in the background while the response streams. */
  async exportPhotos(schoolId: number, program: RegistrationProgram, query: any) {
    const registrations = await this.students(program).findMany({
      where: {
        ...registrationFilterWhere(schoolId, program, query),
        [program.photoField]: { not: '' },
      },
      orderBy: [{ section: 'asc' }, { roll: 'asc' }],
    });
    if (registrations.length === 0) {
      throw new NotFoundException('No photos found for the selected filters');
    }

    const archive = archiver('zip', { zlib: { level: 9 } });
    void (async () => {
      try {
        for (const reg of registrations) {
          try {
            const photoKey = reg[program.photoField];
            if (!photoKey) continue;
            const buffer = await getFileBuffer(photoKey);
            if (buffer) {
              const extension = path.extname(photoKey) || '.jpg';
              archive.append(buffer, {
                name: `${reg.section || 'NoSection'}_${reg.roll || 'NoRoll'}${extension}`,
              });
            }
          } catch (err) {
            console.error(`Failed to fetch photo for student ${reg.student_name_en}:`, err);
          }
        }
      } finally {
        await archive.finalize();
      }
    })();

    const year = String(pickYear(query ?? {}, program.queryYearKeys) ?? 'All');
    const filename = `${program.files.photosZipPrefix}_${year}_${query.section || 'All'}.zip`;
    return { archive, filename };
  }
}
