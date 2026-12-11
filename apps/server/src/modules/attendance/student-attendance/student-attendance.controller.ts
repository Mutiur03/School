import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { saveAttendanceSchema } from '@school/shared-schemas';
import type { SaveAttendanceData } from '@school/shared-schemas';
import { Auth } from '../../../common/auth.guard.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import { AttendanceQueryDto } from './dto/attendance-query.dto.js';
import { StudentAttendanceService } from './student-attendance.service.js';

@Controller('attendance')
@UseGuards(Auth('admin', 'teacher'))
export class StudentAttendanceController {
  constructor(private readonly attendance: StudentAttendanceService) {}

  @Get()
  findAll(@SchoolId() schoolId: number, @Query() q: AttendanceQueryDto) {
    return this.attendance.findAll(schoolId, q);
  }

  /** Save marks; with `sms` in the body the guardians are texted too. */
  @Post()
  create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(saveAttendanceSchema)) dto: SaveAttendanceData,
  ) {
    return this.attendance.save(schoolId, dto);
  }
}
