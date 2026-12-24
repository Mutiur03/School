import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  addSubjectsSchema,
  cloneSubjectsSchema,
  updateSubjectSchema,
  type AddSubjectsData,
  type CloneSubjectsData,
  type UpdateSubjectData,
} from '@school/shared-schemas';
import { Activity } from '../../common/activity/activity.decorator.js';
import { line, classText, names, of } from '../../common/activity/targets.js';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { SubjectService } from './subject.service.js';

/** Subjects (admin writes; teachers read for mark entry). */
@Controller('subjects')
export class SubjectController {
  constructor(private readonly subjects: SubjectService) {}

  @Get()
  @UseGuards(Auth('admin', 'teacher'))
  findAll(@SchoolId() schoolId: number) {
    return this.subjects.findAll(schoolId);
  }

  @Post()
  @Activity('classes', 'added', 'Added subjects', {
    detail: ({ body }) =>
      line(names(body.subjects, 'subject'), classText(body.subjects?.[0]?.class)),
  })
  @UseGuards(Auth('admin'))
  async create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(addSubjectsSchema)) dto: AddSubjectsData,
  ) {
    await this.subjects.create(schoolId, dto.subjects);
  }

  /** Copies a year's subjects to an empty year; answers old id → new id. */
  @Post('clones')
  @Activity('classes', 'added', 'Copied the subjects of a year', {
    detail: ({ body }) => `${body.fromYear} to ${body.toYear}`,
  })
  @UseGuards(Auth('admin'))
  clone(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(cloneSubjectsSchema)) dto: CloneSubjectsData,
  ) {
    return this.subjects.clone(schoolId, dto.fromYear, dto.toYear);
  }

  @Patch(':id')
  @Activity('classes', 'changed', 'Changed a subject', { target: of.subject })
  @UseGuards(Auth('admin'))
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(updateSubjectSchema)) dto: UpdateSubjectData,
  ) {
    return this.subjects.update(schoolId, id, dto);
  }

  @Delete(':id')
  @Activity('classes', 'deleted', 'Deleted a subject', { target: of.subject })
  @UseGuards(Auth('admin'))
  async remove(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    await this.subjects.remove(schoolId, id);
  }
}
