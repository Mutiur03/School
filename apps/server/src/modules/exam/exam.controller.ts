import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  addExamsSchema,
  examRoutineSchema,
  examVisibilitySchema,
  updateExamSchema,
} from '@school/shared-schemas';
import type {
  AddExamsSchemaData,
  ExamRoutineData,
  ExamVisibilityData,
  UpdateExamSchemaData,
} from '@school/shared-schemas';
import { Activity } from '../../common/activity/activity.decorator.js';
import { count, names, of } from '../../common/activity/targets.js';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { UploadUrlQueryDto } from '../../common/upload-url.dto.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { ExamOverviewQueryDto } from './dto/exam-overview-query.dto.js';
import { ExamOverviewService } from './exam-overview.service.js';
import { ExamService } from './exam.service.js';

@Controller('exams')
export class ExamController {
  constructor(
    private readonly exams: ExamService,
    private readonly overview: ExamOverviewService,
  ) {}

  /** Public: the school comes from the host (student portal + public exam-routine page). */
  @Get()
  findAll(@SchoolId() schoolId: number) {
    return this.exams.findAll(schoolId);
  }

  /** The admin exams page: all exams, plus progress and result PDFs of the exams of `year`. */
  @Get('overview')
  @UseGuards(Auth('admin'))
  findOverview(@SchoolId() schoolId: number, @Query() q: ExamOverviewQueryDto) {
    return this.overview.get(schoolId, q.year, q.date);
  }

  @Get('upload-url')
  @UseGuards(Auth('admin'))
  uploadUrl(@SchoolId() schoolId: number, @Query() q: UploadUrlQueryDto) {
    return this.exams.getRoutineUploadUrl(schoolId, q.filename, q.contentType);
  }

  @Post()
  @Activity('exams', 'added', 'Added exams', {
    detail: ({ body, result }) =>
      names(result, 'exam', 'exam_name') || count(body.exams?.length, 'exam'),
  })
  @UseGuards(Auth('admin'))
  create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(addExamsSchema)) body: AddExamsSchemaData,
  ) {
    return this.exams.create(schoolId, body.exams);
  }

  @Patch(':id')
  @Activity('exams', 'changed', 'Changed an exam', { target: of.exam })
  @UseGuards(Auth('admin'))
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(updateExamSchema)) body: UpdateExamSchemaData,
  ) {
    return this.exams.update(schoolId, id, body);
  }

  /** Publish / hide results; returns `{ exam, queued }` (marksheets queued for generation). */
  @Patch(':id/visibility')
  @Activity(
    'exams',
    'changed',
    ({ body }) => (body.visible ? 'Published results' : 'Hid results'),
    { target: of.exam },
  )
  @UseGuards(Auth('admin'))
  setVisibility(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(examVisibilitySchema)) body: ExamVisibilityData,
  ) {
    return this.exams.setVisibility(schoolId, id, body.visible);
  }

  @Delete(':id')
  @Activity('exams', 'deleted', 'Deleted an exam', { target: of.exam })
  @UseGuards(Auth('admin'))
  remove(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.exams.remove(schoolId, id);
  }

  @Put(':id/routine')
  @Activity('exams', 'changed', 'Uploaded an exam routine', { target: of.exam })
  @UseGuards(Auth('admin'))
  saveRoutine(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(examRoutineSchema)) body: ExamRoutineData,
  ) {
    return this.exams.saveRoutine(schoolId, id, body.key);
  }

  @Delete(':id/routine')
  @Activity('exams', 'deleted', 'Deleted an exam routine', { target: of.exam })
  @UseGuards(Auth('admin'))
  removeRoutine(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.exams.removeRoutine(schoolId, id);
  }
}
