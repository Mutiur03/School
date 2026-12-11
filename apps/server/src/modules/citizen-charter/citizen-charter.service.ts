import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { prisma } from '@/config/prisma.js';
import {
  fileDocFields,
  assertTenantR2Key,
  presignTenantUpload,
  swapR2Key,
} from '@/utils/r2Key.util.js';

@Injectable()
export class CitizenCharterService {
  async getPresignedUploadUrl(filename: string, contentType: string) {
    if (contentType !== 'application/pdf') {
      throw new BadRequestException('Only PDF files are allowed');
    }
    return presignTenantUpload('citizen-charter', filename, contentType);
  }

  async upsertCharter(key: string, schoolId?: number) {
    assertTenantR2Key(key);
    const existing = await prisma.citizenCharter.findFirst({
      where: schoolId ? { school_id: schoolId } : undefined,
      orderBy: { updated_at: 'desc' },
    });

    if (existing) await swapR2Key(existing.public_id, key);

    const data = {
      ...fileDocFields(key),
      ...(schoolId ? { school_id: schoolId } : {}),
      updated_at: new Date(),
    };

    return existing
      ? await prisma.citizenCharter.update({ where: { id: existing.id }, data })
      : await prisma.citizenCharter.create({ data });
  }

  async getCharter(schoolId?: number) {
    const charter = await prisma.citizenCharter.findFirst({
      where: schoolId ? { school_id: schoolId } : undefined,
      orderBy: { updated_at: 'desc' },
    });

    if (!charter) {
      throw new NotFoundException('Citizen charter not found');
    }
    return charter;
  }
}
