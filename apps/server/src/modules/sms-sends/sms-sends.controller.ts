import { Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { Activity } from '../../common/activity/activity.decorator.js';
import { of } from '../../common/activity/targets.js';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { SmsSendsQueryDto } from './dto/sms-sends.dto.js';
import { SmsSendsService } from './sms-sends.service.js';

/** The Sent list of the SMS screen: sends with their counts, one send's texts, retry failed. */
@Controller('sms/sends')
@UseGuards(Auth('admin'))
export class SmsSendsController {
  constructor(private readonly sends: SmsSendsService) {}

  @Get()
  findAll(@SchoolId() schoolId: number, @Query() q: SmsSendsQueryDto) {
    return this.sends.findAll(schoolId, q);
  }

  @Get(':id')
  findOne(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.sends.findOne(schoolId, id);
  }

  @Post(':id/retries')
  @Activity('sms', 'sent', 'Sent failed texts again', { target: of.smsSend })
  retry(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.sends.retryFailed(schoolId, id);
  }
}
