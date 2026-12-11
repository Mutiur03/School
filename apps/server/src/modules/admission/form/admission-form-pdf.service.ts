import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { generateAdmissionPDF } from './admission-form-pdf.js';

/** Renders the applicant's submitted form (puppeteer template in `admission-form-pdf.ts`). */
@Injectable()
export class AdmissionFormPdfService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async generate(form: { id: string; school_id: number }) {
    return Buffer.from(await generateAdmissionPDF(form, this.prisma));
  }
}
