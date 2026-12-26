import { Injectable, NotFoundException } from '@nestjs/common';
import { prisma } from '@/config/prisma.js';
import {
  assertTenantR2Key,
  deleteFromR2IfPresent,
  pdfDocFields,
  presignTenantUpload,
  swapR2Key,
} from '@/utils/r2Key.util.js';

@Injectable()
export class SyllabusService {
  getPresignedUploadUrl(filename: string, contentType: string) {
    return presignTenantUpload('syllabus', filename, contentType);
  }

  async createSyllabus(data: { key: string; class: number; year: number }, schoolId?: number) {
    assertTenantR2Key(data.key);
    return prisma.syllabus.create({
      data: {
        class: data.class,
        year: data.year,
        ...pdfDocFields(data.key),
        ...(schoolId ? { school_id: schoolId } : {}),
      },
    });
  }

  async listSyllabus(filters: { class?: string; year?: string }, schoolId?: number) {
    const where: Record<string, unknown> = {};
    if (filters.class) where.class = parseInt(filters.class, 10);
    if (filters.year) where.year = parseInt(filters.year, 10);
    if (schoolId) where.school_id = schoolId;

    return prisma.syllabus.findMany({ where });
  }

  async deleteSyllabus(id: number, schoolId?: number) {
    const syllabus = await prisma.syllabus.findFirst({
      where: schoolId ? { id, school_id: schoolId } : { id },
    });

    if (!syllabus) {
      throw new NotFoundException('Syllabus not found');
    }

    await deleteFromR2IfPresent(syllabus.public_id);
    await prisma.syllabus.delete({ where: { id } });
  }

  async updateSyllabus(
    id: number,
    data: { class?: number; year?: number; key?: string },
    schoolId?: number,
  ) {
    const syllabus = await prisma.syllabus.findFirst({
      where: schoolId ? { id, school_id: schoolId } : { id },
    });

    if (!syllabus) {
      throw new NotFoundException('Syllabus not found');
    }

    let urls = {
      pdf_url: syllabus.pdf_url,
      public_id: syllabus.public_id,
      download_url: syllabus.download_url,
    };

    if (data.key) {
      await swapR2Key(syllabus.public_id, data.key);
      urls = pdfDocFields(data.key);
    }

    return prisma.syllabus.update({
      where: { id },
      data: {
        class: data.class,
        year: data.year,
        ...urls,
        ...(schoolId ? { school_id: schoolId } : {}),
      },
    });
  }
}
