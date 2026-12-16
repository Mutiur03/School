import {
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { NodeResponse as Response } from '@nestjs/platform-node';
import { Auth } from '../../common/auth.guard.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import type { AuthUser } from '../../common/current-user.decorator.js';
import { pdfFile } from '../../common/pdf-file.js';
import { ExamQueryDto, YearQueryDto } from '../../common/query.dto.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { MarksheetCacheService } from './cache/marksheet-cache.service.js';
import { SectionExamQueryDto } from './dto/marksheet-query.dto.js';
import { MarksheetJobsService } from './jobs/marksheet-jobs.service.js';
import { ClassSummaryService } from './pdf/class-summary.service.js';

/** Marksheet PDFs (served from the worker's R2 cache) and generation status. */
@Controller('marksheets')
export class MarksheetsController {
  constructor(
    private readonly cache: MarksheetCacheService,
    private readonly jobs: MarksheetJobsService,
    private readonly summary: ClassSummaryService,
  ) {}

  /** Per-exam marksheet (a year-end exam renders the session design). */
  @Get('students/:studentId')
  @UseGuards(Auth('admin', 'teacher', 'student'))
  async findOne(
    @SchoolId() schoolId: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Query() q: ExamQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    const { buffer, studentName } = await this.cache.serve(
      schoolId,
      studentId,
      q.year,
      q.exam,
      user,
    );
    return pdfFile(buffer, `marksheet_${studentName}_${q.exam}_${q.year}.pdf`);
  }

  @Get('students/:studentId/session')
  @UseGuards(Auth('admin', 'teacher', 'student'))
  async findSession(
    @SchoolId() schoolId: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Query() q: YearQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    const { buffer } = await this.cache.serveSessionStudent(schoolId, studentId, q.year, user);
    return pdfFile(buffer, `session_marksheet_${studentId}_${q.year}.pdf`);
  }

  @Get('session')
  @UseGuards(Auth('admin'))
  async findAllSession(
    @SchoolId() schoolId: number,
    @Query() q: YearQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    const { buffer } = await this.cache.serveSessionYear(schoolId, q.year, user);
    return pdfFile(buffer, `all_marksheets_${q.year}.pdf`);
  }

  /**
   * Whole-class (or section) bundle. 200 `{ url }` of the cached PDF when it is ready soon; otherwise
   * 202 `{ queued: true, notificationId }` and the caller is notified when it is done.
   */
  @Get('classes/:class/bundle')
  @UseGuards(Auth('admin', 'teacher'))
  async findBundle(
    @SchoolId() schoolId: number,
    @Param('class', ParseIntPipe) cls: number,
    @Query() q: SectionExamQueryDto,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const served = await this.cache.serveBundle(schoolId, q.year, cls, q.exam, user, q.section);
    if ('queued' in served) res.status(202);
    return served;
  }

  @Get('classes/:class/summary')
  @UseGuards(Auth('admin', 'teacher'))
  async findSummary(
    @SchoolId() schoolId: number,
    @Param('class', ParseIntPipe) cls: number,
    @Query() q: SectionExamQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    const { buffer, filename } = await this.summary.generateClassSummaryPDF(
      schoolId,
      cls,
      q.year,
      q.exam,
      user,
      q.section,
    );
    return pdfFile(buffer, filename, 'attachment');
  }

  /** The results page: every student's grades, GPA, what failed or is missing, and exam rank. */
  @Get('classes/:class/results')
  @UseGuards(Auth('admin', 'teacher'))
  @Header('Cache-Control', 'no-store')
  async findResults(
    @SchoolId() schoolId: number,
    @Param('class', ParseIntPipe) cls: number,
    @Query() q: SectionExamQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.summary.classResults(schoolId, cls, q.year, q.exam, user, q.section);
  }

  /** The exams page: students with every mark in, per class of the exam, and marks entered. */
  @Get('exams/:examId/progress')
  @UseGuards(Auth('admin'))
  @Header('Cache-Control', 'no-store')
  async findProgress(
    @SchoolId() schoolId: number,
    @Param('examId', ParseIntPipe) examId: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.summary.examProgress(schoolId, examId, user);
  }

  /** Progress must not be cached (CDN/browser 304s freeze the UI mid-queue). */
  @Get('exams/:examId/status')
  @UseGuards(Auth('admin', 'teacher'))
  @Header('Cache-Control', 'no-store')
  async findStatus(@SchoolId() schoolId: number, @Param('examId', ParseIntPipe) examId: number) {
    return this.jobs.statusCounts(schoolId, examId);
  }
}
