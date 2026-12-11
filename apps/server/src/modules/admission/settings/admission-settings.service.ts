import path from 'path';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { AdmissionNoticeUploadData, AdmissionSettingsData } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { getUploadUrl } from '@/config/r2.js';
import { redis } from '@/config/redis.js';
import { env } from '@/config/env.js';
import { deleteFromR2IfPresent } from '@/utils/r2Key.util.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { assertSchoolKey, schoolKey } from '../admission-keys.js';

const STRING_FIELDS = [
  'instruction',
  'ingikar',
  'class_list',
  ...(['attachment_instruction', 'list_type', 'user_id', 'serial_no'] as const).flatMap((f) =>
    [6, 7, 8, 9].map((c) => `${f}_class${c}` as `${typeof f}_class6`),
  ),
] as const;

const cacheKey = (schoolId: number) => `admission:${schoolId}`;

/** The settings row as served: the notice key doubles as preview/download URL. */
export const formatAdmission = (record: Record<string, unknown> | null) =>
  record
    ? { ...record, notice_key: record.preview_url, download_url: record.preview_url }
    : {
        id: 0,
        preview_url: null,
        download_url: null,
        public_id: null,
        admission_open: false,
        admission_year: new Date().getFullYear(),
        instruction: 'Please follow the instructions carefully',
        notice_key: null,
      };

@Injectable()
export class AdmissionSettingsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async find(schoolId: number) {
    const key = cacheKey(schoolId);
    const cached = await redis.get(key);
    if (cached) return JSON.parse(cached);

    const row = await this.prisma.admission.findUnique({ where: { school_id: schoolId } });
    const formatted = formatAdmission(row);
    await redis.set(key, JSON.stringify(formatted), 'EX', env.SHORT_TERM_CACHE_TTL);
    return formatted;
  }

  /** Create or update the school's single settings row (partial: only sent fields change). */
  async upsert(schoolId: number, data: AdmissionSettingsData) {
    const fields: Record<string, unknown> = {};
    if (data.admission_year !== undefined) fields.admission_year = data.admission_year;
    if (data.admission_open !== undefined) {
      fields.admission_open =
        data.admission_open === true ||
        data.admission_open === 'true' ||
        data.admission_open === '1';
    }
    for (const f of STRING_FIELDS) if (data[f] !== undefined) fields[f] = String(data[f]);

    if (data.notice_key) {
      assertSchoolKey(schoolId, data.notice_key);
      const existing = await this.prisma.admission.findUnique({
        where: { school_id: schoolId },
        select: { preview_url: true },
      });
      if (existing?.preview_url && existing.preview_url !== data.notice_key) {
        await deleteFromR2IfPresent(existing.preview_url);
      }
      Object.assign(fields, {
        public_id: data.notice_key,
        preview_url: data.notice_key,
        download_url: data.notice_key,
      });
    }

    const row = await this.prisma.admission.upsert({
      where: { school_id: schoolId },
      update: fields,
      create: { ...fields, school_id: schoolId },
    });
    await redis.del(cacheKey(schoolId));
    return formatAdmission(row);
  }

  async removeNotice(schoolId: number) {
    const existing = await this.prisma.admission.findFirst({ where: { school_id: schoolId } });
    if (!existing) throw new NotFoundException('Admission not found');
    await deleteFromR2IfPresent(existing.preview_url);

    const row = await this.prisma.admission.update({
      where: { id: existing.id, school_id: schoolId },
      data: { preview_url: null, download_url: null, public_id: null },
    });
    await redis.del(cacheKey(schoolId));
    return formatAdmission(row);
  }

  async getNoticeUploadUrl(schoolId: number, { filename, filetype }: AdmissionNoticeUploadData) {
    const key = schoolKey(
      schoolId,
      `notices/admission-notice-${Date.now()}${path.extname(filename) || '.pdf'}`,
    );
    return { uploadUrl: await getUploadUrl(key, filetype), key };
  }
}
