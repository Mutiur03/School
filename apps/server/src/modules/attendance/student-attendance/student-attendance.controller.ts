import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { saveAttendanceSchema } from '@school/shared-schemas';
import type { SaveAttendanceData } from '@school/shared-schemas';
import { Activity } from '../../../common/activity/activity.decorator.js';
import { attendanceText } from '../../../common/activity/targets.js';
import { Auth } from '../../../common/auth.guard.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import { AttendanceTodayService } from './attendance-today.service.js';
import { AttendanceQueryDto } from './dto/attendance-query.dto.js';
import { StudentAttendanceService } from './student-attendance.service.js';

@Controller('attendance')
@UseGuards(Auth('admin', 'teacher'))
export class StudentAttendanceController {
  constructor(
    private readonly attendance: StudentAttendanceService,
    private readonly todayService: AttendanceTodayService,
  ) {}

  @Get()
  findAll(@SchoolId() schoolId: number, @Query() q: AttendanceQueryDto) {
    return this.attendance.findAll(schoolId, q);
  }

  /** Classes and sections with enrolled students this year, and whether each has marks today. */
  @Get('today')
  today(@SchoolId() schoolId: number) {
    return this.todayService.get(schoolId);
  }

  /** Save marks; with `sms` in the body the guardians are texted too. */
  @Post()
  @Activity('attendance', 'changed', 'Saved attendance', {
    when: ({ body }) => body.records?.length > 0,
    detail: attendanceText,
  })
  create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(saveAttendanceSchema)) dto: SaveAttendanceData,
  ) {
    return this.attendance.save(schoolId, dto);
  }
}
