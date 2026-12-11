import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { attendanceSmsSchema } from '@school/shared-schemas';
import type { AttendanceSmsData } from '@school/shared-schemas';
import { Auth } from '../../../common/auth.guard.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import { AttendanceSmsService } from './attendance-sms.service.js';

/** Text guardians the attendance already saved for a class and day. */
@Controller('attendance/sms')
@UseGuards(Auth('admin', 'teacher'))
export class AttendanceSmsController {
  constructor(private readonly sms: AttendanceSmsService) {}

  @Post()
  create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(attendanceSmsSchema)) dto: AttendanceSmsData,
  ) {
    return this.sms.send(schoolId, dto);
  }
}
