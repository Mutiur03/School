import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { getFileBuffer, uploadToR2 } from '@/config/r2.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { schoolKey } from '../admission-keys.js';
import { generateAdmissionPDF } from './admission-form-pdf.js';

type Form = { id: string; school_id: number; status: string | null; pdf_path: string | null };

/** Renders the applicant's submitted form (puppeteer template in `admission-form-pdf.ts`). */
@Injectable()
export class AdmissionFormPdfService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async generate(form: { id: string; school_id: number }) {
    return Buffer.from(await generateAdmissionPDF(form, this.prisma));
  }

  /**
   * A confirmed form's PDF is made once and kept in R2 (cleared again on edit or status change);
   * `now` or an unconfirmed form always renders fresh.
   */
  async file(form: Form, now = false) {
    const keep = !now && form.status === 'approved';
    if (keep && form.pdf_path) {
      const kept = await getFileBuffer(form.pdf_path);
      if (kept) return kept;
    }
    const pdf = await this.generate(form);
    if (keep) {
      const key = schoolKey(form.school_id, `admission-pdfs/${form.id}-${Date.now()}.pdf`);
      await uploadToR2(key, pdf);
      await this.prisma.admission_form.update({
        where: { id: form.id, school_id: form.school_id },
        data: { pdf_path: key, pdf_generated_at: new Date() },
      });
    }
    return pdf;
  }
}
