import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import { hasGroups, VALID_GROUPS } from '@school/shared-schemas';
import type { updateAcademicSchema } from '@school/shared-schemas';
import type { z } from 'zod';
import { PRISMA } from '../../../common/prisma.module.js';
import { SchoolClassesService } from '../../school-classes/school-classes.service.js';
import { batchOf, loginIdOf } from '../student.shared.js';

/** A student's per-year enrollment (class, section, roll, group). */
@Injectable()
export class EnrollmentService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly schoolClasses: SchoolClassesService,
  ) {}

  /**
   * Class and section must be in the school's list. Classes 9-12 need a valid group, other classes have none. When the class change moves the
   * student to another batch, the batch and login id follow the new class/section/roll.
   */
  async update(schoolId: number, id: number, updates: z.infer<typeof updateAcademicSchema>) {
    const current =
      updates.class === undefined || updates.section === undefined
        ? await this.prisma.student_enrollments.findFirstOrThrow({
            where: { id, school_id: schoolId },
            select: { class: true, section: true },
          })
        : null;
    const cls = updates.class ?? current!.class;
    const section = await this.schoolClasses.checkSection(
      schoolId,
      cls,
      updates.section ?? current!.section,
    );

    if (hasGroups(cls) && !VALID_GROUPS.includes((updates.group ?? '') as never)) {
      throw new BadRequestException('Group is required for class 9-12 and must be valid.');
    }
    const data = { ...updates, section, ...(hasGroups(cls) ? {} : { group: null }) };

    const classes = await this.schoolClasses.findAll(schoolId);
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
      const newBatch = batchOf({ year: currentYear, class: enrollment.class }, classes);
      if (newBatch !== parseInt(student.batch)) {
        await tx.students.update({
          where: { id: enrollment.student_id, school_id: schoolId },
          data: {
            batch: String(newBatch),
            login_id: loginIdOf(
              {
                year: enrollment.year || currentYear,
                class: enrollment.class,
                section: enrollment.section,
                roll: enrollment.roll,
              },
              classes,
            ),
          },
        });
      }
      return enrollment;
    });
  }
}
