import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { resolveR2FileBuffer } from '@/config/r2.js';
import { schoolWebsiteHost } from '@/utils/schoolPublicOrigin.util.js';
import { PRISMA } from '../../../common/prisma.module.js';
import { generatePDF } from './testimonial-pdf.js';

const dmy = (dob: string) => (/^\d{4}-\d{2}-\d{2}$/.test(dob) ? dob.split('-').reverse().join('/') : dob);

/** Testimonial certificate for one student (newest enrollment). */
@Injectable()
export class StudentTestimonialService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async generate(schoolId: number, studentId: number) {
    const student = await this.prisma.students.findFirstOrThrow({
      where: { id: studentId, school_id: schoolId },
      include: { enrollments: { orderBy: { year: 'desc' }, take: 1 } },
    });
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: {
        name: true,
        upazila: true,
        district: true,
        customDomain: true,
        eiin: true,
        schoolCode: true,
        ownership: true,
        logo: true,
      },
    });

    const address = [
      { title: 'Village/ Road No/ House No:', value: student.village },
      { title: 'Post Office:', value: student.post_office },
      { title: 'Upazila/ Thana:', value: student.upazila },
      { title: 'District:', value: student.district },
    ].flatMap((a) => (a.value ? [{ title: a.title, value: a.value }] : []));
    const webHost = schoolWebsiteHost(school?.customDomain);
    const enrollment = student.enrollments[0];

    return generatePDF({
      school_name: school?.name?.trim() || 'School',
      // PDF header: upazila + district only, never the full address.
      school_location: [school?.upazila, school?.district]
        .map((s) => s?.trim())
        .filter(Boolean)
        .join(', '),
      school_website: webHost ? `https://${webHost}` : '',
      school_codes: [
        school?.eiin && `EIIN: ${school.eiin}`,
        school?.schoolCode && `School Code: ${school.schoolCode}`,
      ]
        .filter(Boolean)
        .join(', '),
      is_gov: school?.ownership === 'Government',
      logoBuffer: school?.logo ? await resolveR2FileBuffer(school.logo, schoolId) : null,
      name: student.name || 'N/A',
      father_name: student.father_name || 'N/A',
      mother_name: student.mother_name || 'N/A',
      roll: enrollment?.roll || 'N/A',
      class: enrollment?.class || 'N/A',
      section: enrollment?.section || 'N/A',
      session: enrollment?.year || 'N/A',
      dob: dmy(student.dob || '') || 'N/A',
      student_id: student.login_id ? student.login_id.toString() : 'N/A',
      id: student.id,
      imageKey: student.image || null,
      address: address.length > 0 ? address : null,
    });
  }
}
