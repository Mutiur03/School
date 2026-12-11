import path from 'path';
import crypto from 'crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AdmissionResultCreateData,
  AdmissionResultMultipartCompleteData,
  AdmissionResultMultipartSignData,
  AdmissionResultUpdateData,
  AdmissionResultUploadRequestData,
} from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import {
  completeMultipartUpload,
  createMultipartUpload,
  getMultipartPartUrl,
  getUploadUrl,
} from '@/config/r2.js';
import { deleteFromR2IfPresent } from '@/utils/r2Key.util.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { assertSchoolKey, schoolKey } from '../admission-keys.js';
import type { AdmissionResultQueryDto } from './dto/admission-result-query.dto.js';

export const MULTIPART_THRESHOLD = 50 * 1024 * 1024;
export const CHUNK_SIZE = 10 * 1024 * 1024;

/** The three uploaded PDFs of a result row (key column + its `_public_id` marker). */
const LISTS = ['merit_list', 'waiting_list_1', 'waiting_list_2'] as const;

@Injectable()
export class AdmissionResultService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  findAll(schoolId: number, q: AdmissionResultQueryDto = {}) {
    return this.prisma.admission_result.findMany({
      where: {
        school_id: schoolId,
        ...(q.class_name ? { class_name: q.class_name } : {}),
        ...(q.admission_year ? { admission_year: parseInt(q.admission_year, 10) } : {}),
      },
      orderBy: [{ admission_year: 'desc' }, { class_name: 'asc' }],
    });
  }

  async findOne(schoolId: number, id: number) {
    const row = await this.prisma.admission_result.findFirst({
      where: { id, school_id: schoolId },
    });
    if (!row) throw new NotFoundException('Admission result not found');
    return row;
  }

  async create(schoolId: number, data: AdmissionResultCreateData) {
    const existing = await this.prisma.admission_result.findFirst({
      where: {
        school_id: schoolId,
        class_name: data.class_name,
        admission_year: data.admission_year,
      },
    });
    if (existing) {
      throw new ConflictException(
        `Result already exists for Class ${data.class_name} - Year ${data.admission_year}. Please update the existing result instead.`,
      );
    }
    for (const list of LISTS) assertSchoolKey(schoolId, data[list]);

    return this.prisma.admission_result.create({
      data: {
        school_id: schoolId,
        class_name: data.class_name,
        admission_year: data.admission_year,
        merit_list: data.merit_list ?? null,
        merit_list_public_id: data.merit_list ? 'r2' : null,
        waiting_list_1: data.waiting_list_1 ?? null,
        waiting_list_1_public_id: data.waiting_list_1 ? 'r2' : null,
        waiting_list_2: data.waiting_list_2 ?? null,
        waiting_list_2_public_id: data.waiting_list_2 ? 'r2' : null,
      },
    });
  }

  async update(schoolId: number, id: number, data: AdmissionResultUpdateData) {
    const existing = await this.findOne(schoolId, id);
    const fields: Record<string, string | number | null> = {};
    if (data.class_name) fields.class_name = data.class_name;
    if (data.admission_year) fields.admission_year = data.admission_year;

    for (const list of LISTS) {
      const key = data[list];
      if (key === undefined) continue;
      assertSchoolKey(schoolId, key);
      if (existing[list] && existing[list] !== key) await deleteFromR2IfPresent(existing[list]);
      fields[list] = key;
      fields[`${list}_public_id`] = key ? 'r2' : null;
    }

    return this.prisma.admission_result.update({
      where: { id, school_id: schoolId },
      data: fields,
    });
  }

  async remove(schoolId: number, id: number) {
    const existing = await this.findOne(schoolId, id);
    for (const list of LISTS) await deleteFromR2IfPresent(existing[list]);
    await this.prisma.admission_result.delete({ where: { id, school_id: schoolId } });
  }

  /** One presigned target per file (simple PUT, or a multipart upload for files over 50 MB). */
  createUploadUrls(schoolId: number, data: AdmissionResultUploadRequestData) {
    const folder = `admission-results/${String(data.admissionYear).trim()}/class-${data.className
      .trim()
      .replace(/[^a-zA-Z0-9-_]+/g, '_')}`;

    return Promise.all(
      data.files.map(async ({ filename, contentType, fileSize, type }) => {
        const key = schoolKey(
          schoolId,
          `${folder}/${type}-${data.admissionYear}-${Date.now()}-${crypto.randomUUID()}${path.extname(filename)}`,
        );
        try {
          if (fileSize > MULTIPART_THRESHOLD) {
            const uploadId = await createMultipartUpload(key, contentType);
            return {
              success: true,
              mode: 'multipart' as const,
              filename,
              type,
              key,
              uploadId,
              chunkSize: CHUNK_SIZE,
            };
          }
          const uploadUrl = await getUploadUrl(key, contentType);
          return { success: true, mode: 'simple' as const, filename, type, key, uploadUrl };
        } catch (err) {
          console.error('Result upload init error:', err);
          return { success: false, filename, error: 'Failed to generate upload URL' };
        }
      }),
    );
  }

  async createPartUrl(schoolId: number, data: AdmissionResultMultipartSignData) {
    assertSchoolKey(schoolId, data.key);
    return { url: await getMultipartPartUrl(data.key, data.uploadId, data.partNumber) };
  }

  async completeMultipart(schoolId: number, data: AdmissionResultMultipartCompleteData) {
    assertSchoolKey(schoolId, data.key);
    await completeMultipartUpload(data.key, data.uploadId, data.parts);
    return { key: data.key };
  }
}
