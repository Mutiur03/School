import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@/generated/prisma/client.js';
import { rlsTransaction } from '@/config/prisma.js';
import { planYearEndCascade } from '@/modules/exam-type/exam-year-end.js';
import type { ExamTypeSchemaData } from '@school/shared-schemas';
import { PRISMA } from '../../common/prisma.module.js';

/**
 * Exam-type catalog (super admin, shared by every school) and the per-school assignment.
 * Catalog methods take no school id: the catalog has none. Assignment methods take the school.
 */
@Injectable()
export class ExamTypeService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async findAll() {
    const types = await this.prisma.exam_types.findMany({
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      include: {
        assignments: { select: { school_id: true } },
        exams: {
          select: {
            exam_year: true,
            exam_name: true,
            levels: true,
            school: { select: { id: true, name: true } },
          },
          orderBy: [{ exam_year: 'desc' }, { id: 'asc' }],
        },
      },
    });

    return types.map(({ assignments, exams, ...type }) => ({
      ...type,
      school_ids: assignments.map((row) => row.school_id),
      exam_count: exams.length,
      used_by: exams.map((exam) => ({
        school_id: exam.school.id,
        school_name: exam.school.name,
        exam_year: exam.exam_year,
        exam_name: exam.exam_name,
        levels: exam.levels,
      })),
    }));
  }

  /** Types the super admin gave this school, in display order. */
  async findAssigned(schoolId: number) {
    const rows = await this.prisma.school_exam_types.findMany({
      where: { school_id: schoolId },
      include: { exam_type: true },
    });

    return rows
      .map((row) => row.exam_type)
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  }

  async create(data: ExamTypeSchemaData) {
    const name = data.name.trim();
    if (await this.prisma.exam_types.findFirst({ where: { name } })) {
      throw new BadRequestException(`Exam type "${name}" already exists`);
    }

    return rlsTransaction(async (tx) => {
      const created = await tx.exam_types.create({
        data: {
          name,
          is_year_end: data.is_year_end,
          sort_order: data.sort_order,
          assign_to_new_schools: data.assign_to_new_schools,
        },
      });
      if (data.school_ids) await this.replaceAssignments(tx, created.id, data.school_ids);
      return created;
    });
  }

  /** Full replace; flipping `is_year_end` cascades to the type's non-frozen exams. */
  async update(id: number, data: ExamTypeSchemaData) {
    if (!(await this.prisma.exam_types.findFirst({ where: { id } }))) {
      throw new NotFoundException('Exam type not found');
    }

    const name = data.name.trim();
    if (await this.prisma.exam_types.findFirst({ where: { name, id: { not: id } } })) {
      throw new BadRequestException(`Exam type "${name}" already exists`);
    }

    const nextFlag = data.is_year_end;

    return rlsTransaction(async (tx) => {
      const updated = await tx.exam_types.update({
        where: { id },
        data: {
          name,
          is_year_end: nextFlag,
          sort_order: data.sort_order,
          assign_to_new_schools: data.assign_to_new_schools,
        },
      });

      if (data.school_ids) await this.replaceAssignments(tx, id, data.school_ids);

      const instances = await tx.exams.findMany({
        where: { exam_type_id: id },
        select: {
          id: true,
          school_id: true,
          exam_year: true,
          levels: true,
          result_date: true,
          is_year_end: true,
        },
      });
      const others = nextFlag
        ? await tx.exams.findMany({
            where: { is_year_end: true, exam_type_id: { not: id } },
            select: { school_id: true, exam_year: true, exam_name: true, levels: true },
          })
        : [];

      const plan = planYearEndCascade(nextFlag, instances, others);
      if (plan.updateIds.length > 0) {
        await tx.exams.updateMany({
          where: { id: { in: plan.updateIds } },
          data: { is_year_end: nextFlag },
        });
      }

      return {
        ...updated,
        cascade: {
          updated: plan.updateIds.length,
          skipped_frozen: plan.skippedFrozen,
          skipped_overlap: plan.skippedOverlap,
        },
      };
    });
  }

  async remove(id: number) {
    const existing = await this.prisma.exam_types.findFirst({ where: { id } });
    if (!existing) throw new NotFoundException('Exam type not found');

    const examCount = await this.prisma.exams.count({ where: { exam_type_id: id } });
    if (examCount > 0) {
      throw new BadRequestException(
        `Cannot delete "${existing.name}": ${examCount} existing exam${examCount === 1 ? '' : 's'} still use it`,
      );
    }

    await this.prisma.exam_types.delete({ where: { id } });
    return existing;
  }

  /** Replaces the set of types a school may use. */
  async setSchoolTypes(schoolId: number, examTypeIds: number[]) {
    if (!(await this.prisma.school.findFirst({ where: { id: schoolId } }))) {
      throw new NotFoundException('School not found');
    }

    const uniqueIds = [...new Set(examTypeIds)];
    if (uniqueIds.length > 0) {
      const found = await this.prisma.exam_types.count({ where: { id: { in: uniqueIds } } });
      if (found !== uniqueIds.length) {
        throw new BadRequestException('One or more exam types do not exist');
      }
    }

    await rlsTransaction(async (tx) => {
      await tx.school_exam_types.deleteMany({ where: { school_id: schoolId } });
      if (uniqueIds.length === 0) return;
      await tx.school_exam_types.createMany({
        data: uniqueIds.map((exam_type_id) => ({ school_id: schoolId, exam_type_id })),
      });
    });

    return { school_id: schoolId, exam_type_ids: uniqueIds };
  }

  private async replaceAssignments(
    tx: Prisma.TransactionClient,
    examTypeId: number,
    schoolIds: number[],
  ) {
    await tx.school_exam_types.deleteMany({ where: { exam_type_id: examTypeId } });
    if (schoolIds.length === 0) return;
    await tx.school_exam_types.createMany({
      data: schoolIds.map((school_id) => ({ school_id, exam_type_id: examTypeId })),
    });
  }
}
