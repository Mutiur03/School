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
export class ClassRoutineService {
  getPresignedUploadUrl(filename: string, contentType: string) {
    return presignTenantUpload('class_routines', filename, contentType);
  }

  async createPdf(key: string) {
    assertTenantR2Key(key);
    return prisma.class_routine_pdf.create({ data: pdfDocFields(key) });
  }

  async listPdfs() {
    return prisma.class_routine_pdf.findMany({ orderBy: [{ id: 'desc' }] });
  }

  async deletePdf(id: number) {
    const pdf = await prisma.class_routine_pdf.findUnique({ where: { id } });
    if (!pdf) {
      throw new NotFoundException('PDF not found');
    }

    await deleteFromR2IfPresent(pdf.public_id);
    await prisma.class_routine_pdf.delete({ where: { id } });
  }

  async updatePdf(id: number, key?: string) {
    const pdf = await prisma.class_routine_pdf.findUnique({ where: { id } });
    if (!pdf) {
      throw new NotFoundException('PDF not found');
    }

    const updateData: Record<string, string> = {};

    if (key) {
      await swapR2Key(pdf.public_id, key);
      Object.assign(updateData, pdfDocFields(key));
    }

    return prisma.class_routine_pdf.update({ where: { id }, data: updateData });
  }
}
