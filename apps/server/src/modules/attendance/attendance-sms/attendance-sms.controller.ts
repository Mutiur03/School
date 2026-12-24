import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { attendanceSmsSchema } from '@school/shared-schemas';
import type { AttendanceSmsData } from '@school/shared-schemas';
import { Activity } from '../../../common/activity/activity.decorator.js';
import { line, classText } from '../../../common/activity/targets.js';
import { Auth } from '../../../common/auth.guard.js';
import { CurrentUser } from '../../../common/current-user.decorator.js';
import type { AuthUser } from '../../../common/current-user.decorator.js';
import { smsSenderOf } from '../../sms-sends/sms-sender.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import { AttendanceSmsService } from './attendance-sms.service.js';

/** Text guardians the attendance already saved for a class and day. */
@Controller('attendance/sms')
@UseGuards(Auth('admin', 'teacher'))
export class AttendanceSmsController {
  constructor(private readonly sms: AttendanceSmsService) {}

  @Post()
  @Activity('sms', 'sent', 'Sent attendance texts', {
    detail: ({ body }) => line(classText(body.level, body.section), body.date),
  })
  create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(attendanceSmsSchema)) dto: AttendanceSmsData,
    @CurrentUser() user: AuthUser,
  ) {
    return this.sms.send(schoolId, dto, smsSenderOf(user));
  }
}
