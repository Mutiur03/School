import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Activity } from '../../common/activity/activity.decorator.js';
import { line, classText, of, marksText } from '../../common/activity/targets.js';
import { Auth } from '../../common/auth.guard.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import type { AuthUser } from '../../common/current-user.decorator.js';
import { ExamQueryDto, YearQueryDto } from '../../common/query.dto.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import {
  BulkUpdateFourthSubjectDto,
  FourthSubjectCountsQueryDto,
  UpdateFourthSubjectDto,
} from './dto/fourth-subject.dto.js';
import { ClassMarksQueryDto, RosterQueryDto } from './dto/marks-query.dto.js';
import { SaveMarksDto } from './dto/save-marks.dto.js';
import { MarksService } from './marks.service.js';

@Controller('marks')
export class MarksController {
  constructor(private readonly marks: MarksService) {}

  @Put()
  @Activity('marks', 'changed', 'Saved marks', {
    when: ({ result }) => result?.count > 0,
    detail: marksText,
  })
  @UseGuards(Auth('admin', 'teacher'))
  update(@SchoolId() schoolId: number, @Body() dto: SaveMarksDto, @CurrentUser() user: AuthUser) {
    return this.marks.saveMarks(schoolId, dto, user);
  }

  @Get()
  @UseGuards(Auth('admin', 'teacher'))
  findAll(
    @SchoolId() schoolId: number,
    @Query() q: ClassMarksQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.marks.getClassMarks(schoolId, q.class, q.year, q.exam, user);
  }

  @Get('roster')
  @UseGuards(Auth('admin', 'teacher'))
  findRoster(
    @SchoolId() schoolId: number,
    @Query() q: RosterQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.marks.getRoster(schoolId, q.class, q.year, q.section, user);
  }

  @Get('students/:studentId')
  @UseGuards(Auth('admin', 'teacher', 'student'))
  findOne(
    @SchoolId() schoolId: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Query() q: ExamQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.marks.getStudentMarks(schoolId, studentId, q.year, q.exam, user);
  }

  @Get('students/:studentId/exam')
  @UseGuards(Auth('admin', 'teacher', 'student'))
  findExam(
    @SchoolId() schoolId: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Query() q: ExamQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.marks.getExamPreview(schoolId, studentId, q.year, q.exam, user);
  }

  @Get('students/:studentId/session')
  @UseGuards(Auth('admin', 'teacher', 'student'))
  findSession(
    @SchoolId() schoolId: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Query() q: YearQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.marks.getSessionPreview(schoolId, studentId, q.year, user);
  }

  @Patch('students/:studentId/fourth-subject')
  @Activity('marks', 'changed', 'Changed a fourth subject', { target: of.studentOfMarks })
  @UseGuards(Auth('admin', 'teacher'))
  updateFourthSubject(
    @SchoolId() schoolId: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Body() dto: UpdateFourthSubjectDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.marks.updateFourthSubject(
      schoolId,
      studentId,
      dto.year,
      dto.subjectId ?? null,
      user,
    );
  }

  /** Students per group and 4th subject in one class this session (admin "Set 4th subject"). */
  @Get('fourth-subjects/counts')
  @UseGuards(Auth('admin'))
  fourthSubjectCounts(@SchoolId() schoolId: number, @Query() q: FourthSubjectCountsQueryDto) {
    return this.marks.fourthSubjectCounts(schoolId, q.class, q.year);
  }

  @Patch('fourth-subjects')
  @Activity('marks', 'changed', 'Changed the fourth subject of a group', {
    detail: ({ body }) => line(classText(body.class), body.group, body.year),
  })
  @UseGuards(Auth('admin'))
  updateFourthSubjects(@SchoolId() schoolId: number, @Body() dto: BulkUpdateFourthSubjectDto) {
    return this.marks.bulkUpdateFourthSubject(schoolId, dto);
  }
}
