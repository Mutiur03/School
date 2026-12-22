import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { CreateExamSchemaData, UpdateExamSchemaData } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { getUploadUrl } from '@/config/r2.js';
import { overlappingYearEndName } from '@/modules/exam-type/exam-year-end.js';
import { deleteFromR2IfPresent } from '@/utils/r2Key.util.js';
import { PRISMA } from '../../common/prisma.module.js';
import { MarksheetJobsService } from '../marksheets/jobs/marksheet-jobs.service.js';

@Injectable()
export class ExamService {
  private readonly log = new Logger(ExamService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly marksheets: MarksheetJobsService,
  ) {}

  private async resolveAssignedType(schoolId: number, examTypeId: number) {
    const assigned = await this.prisma.school_exam_types.findFirst({
      where: { school_id: schoolId, exam_type_id: examTypeId },
      include: { exam_type: true },
    });
    if (!assigned) throw new BadRequestException('Exam type is not assigned to this school');
    return assigned.exam_type;
  }

  private async assertNoYearEndOverlap(
    schoolId: number,
    year: number,
    levels: number[],
    excludeExamId?: number,
  ) {
    const others = await this.prisma.exams.findMany({
      where: {
        school_id: schoolId,
        exam_year: year,
        is_year_end: true,
        ...(excludeExamId ? { id: { not: excludeExamId } } : {}),
      },
      select: { exam_name: true, levels: true },
    });
    const clash = overlappingYearEndName(levels, others);
    if (clash) {
      throw new BadRequestException(
        `Year-end exam "${clash}" already covers one of these classes in ${year}`,
      );
    }
  }

  findAll(schoolId: number) {
    return this.prisma.exams.findMany({ where: { school_id: schoolId } });
  }

  async create(schoolId: number, exams: CreateExamSchemaData[]) {
    const prepared = [];
    for (const exam of exams) {
      const type = await this.resolveAssignedType(schoolId, exam.exam_type_id);
      const exists = await this.prisma.exams.findFirst({
        where: { school_id: schoolId, exam_type_id: type.id, exam_year: exam.exam_year },
      });
      if (exists) {
        throw new BadRequestException(
          `Exam "${type.name}" for year ${exam.exam_year} already exists`,
        );
      }
      if (type.is_year_end) {
        await this.assertNoYearEndOverlap(schoolId, exam.exam_year, exam.levels);
      }
      prepared.push({
        school_id: schoolId,
        exam_type_id: type.id,
        exam_name: type.name,
        is_year_end: type.is_year_end,
        exam_year: exam.exam_year,
        levels: exam.levels,
        start_date: exam.start_date,
        end_date: exam.end_date,
        result_date: exam.result_date,
        return_date: exam.return_date,
      });
    }

    await this.prisma.exams.createMany({ data: prepared });

    return this.prisma.exams.findMany({
      where: {
        school_id: schoolId,
        exam_type_id: { in: prepared.map((e) => e.exam_type_id) },
        exam_year: { in: prepared.map((e) => e.exam_year) },
      },
    });
  }

  async update(schoolId: number, id: number, data: UpdateExamSchemaData) {
    const existing = await this.prisma.exams.findFirst({ where: { id, school_id: schoolId } });
    if (!existing) throw new NotFoundException('Exam not found');

    const type = await this.resolveAssignedType(
      schoolId,
      data.exam_type_id ?? existing.exam_type_id,
    );
    const year = data.exam_year ?? existing.exam_year;
    const levels = data.levels ?? existing.levels;

    const clash = await this.prisma.exams.findFirst({
      where: { school_id: schoolId, exam_type_id: type.id, exam_year: year, id: { not: id } },
    });
    if (clash) {
      throw new BadRequestException(`Exam "${type.name}" for year ${year} already exists`);
    }
    if (type.is_year_end) await this.assertNoYearEndOverlap(schoolId, year, levels, id);

    const updated = await this.prisma.exams.update({
      where: { id, school_id: schoolId },
      data: {
        exam_type_id: type.id,
        exam_name: type.name,
        is_year_end: type.is_year_end,
        exam_year: year,
        levels,
        start_date: data.start_date,
        end_date: data.end_date,
        result_date: data.result_date,
        return_date: data.return_date,
      },
    });

    if (updated.visible) await this.enqueueMarksheets(updated);
    return updated;
  }

  async setVisibility(schoolId: number, id: number, visible: boolean) {
    const exam = await this.prisma.exams.update({
      where: { id, school_id: schoolId },
      // The time lets the push notification sender see it as new (once per exam).
      data: { visible, published_at: visible ? new Date() : null },
    });
    const queued = visible ? await this.enqueueMarksheets(exam) : 0;
    return { exam, queued };
  }

  /** Publishing (or editing a published exam) regenerates marksheets; a queue failure must not fail the request. */
  private async enqueueMarksheets(exam: { id: number; school_id: number; exam_name: string }) {
    try {
      const res = await this.marksheets.enqueueForExam(exam.school_id, exam.id, exam.exam_name);
      return res?.queued ?? 0;
    } catch (err) {
      this.log.error(
        `Failed to queue marksheets for exam ${exam.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return 0;
    }
  }

  async remove(schoolId: number, id: number) {
    const exam = await this.prisma.exams.findFirst({ where: { id, school_id: schoolId } });
    if (!exam) throw new NotFoundException('Exam not found');
    await this.prisma.exams.deleteMany({ where: { id, school_id: schoolId } });
    return exam;
  }

  async getRoutineUploadUrl(schoolId: number, filename: string, contentType: string) {
    const key = `${schoolId}/exam_routines/${Date.now()}-${filename}`;
    return { uploadUrl: await getUploadUrl(key, contentType), key };
  }

  saveRoutine(schoolId: number, id: number, key: string) {
    if (!key.startsWith(`${schoolId}/`)) {
      throw new ForbiddenException('Invalid storage key for this school');
    }
    return this.prisma.exams.update({
      where: { id, school_id: schoolId },
      data: { routine: key, public_id: key, download_url: key },
    });
  }

  async removeRoutine(schoolId: number, id: number) {
    const exam = await this.prisma.exams.findFirst({ where: { id, school_id: schoolId } });
    if (!exam) throw new NotFoundException('Exam not found');
    if (!exam.routine) throw new BadRequestException('No routine PDF to remove');
    await deleteFromR2IfPresent(exam.public_id);
    return this.prisma.exams.update({
      where: { id, school_id: schoolId },
      data: { routine: null, public_id: null, download_url: null },
    });
  }
}
