import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import { VALID_GROUPS } from '@school/shared-schemas';
import type { updateAcademicSchema } from '@school/shared-schemas';
import type { z } from 'zod';
import { PRISMA } from '../../../common/prisma.module.js';
import { loginIdOf } from '../student.shared.js';

const hasGroup = (cls: number) => cls === 9 || cls === 10;

/** A student's per-year enrollment (class, section, roll, group). */
@Injectable()
export class EnrollmentService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  /**
   * Classes 9-10 need a valid group, other classes have none. When the class change moves the
   * student to another batch, the batch and login id follow the new class/section/roll.
   */
  async update(schoolId: number, id: number, updates: z.infer<typeof updateAcademicSchema>) {
    const cls =
      updates.class ??
      (
        await this.prisma.student_enrollments.findFirstOrThrow({
          where: { id, school_id: schoolId },
          select: { class: true },
        })
      ).class;

    if (hasGroup(cls) && !VALID_GROUPS.includes((updates.group ?? '') as never)) {
      throw new BadRequestException('Group is required for class 9-10 and must be valid.');
    }
    const data = hasGroup(cls) ? updates : { ...updates, group: null };

    return rlsTransaction(async (tx) => {
      const enrollment = await tx.student_enrollments.update({
        where: { id, school_id: schoolId },
        data,
      });
      const student = await tx.students.findFirstOrThrow({
        where: { id: enrollment.student_id, school_id: schoolId },
        select: { batch: true },
      });

      const currentYear = new Date().getFullYear();
      const newBatch = currentYear + 11 - enrollment.class;
      if (newBatch !== parseInt(student.batch)) {
        await tx.students.update({
          where: { id: enrollment.student_id, school_id: schoolId },
          data: {
            batch: String(newBatch),
            login_id: loginIdOf({
              year: enrollment.year || currentYear,
              class: enrollment.class,
              section: enrollment.section.trim().toUpperCase() || 'A',
              roll: enrollment.roll,
            }),
          },
        });
      }
      return enrollment;
    });
  }
}
