import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { updateHeadMessageSchema, type UpdateHeadMessageData } from '@school/shared-schemas';
import { Activity } from '../../common/activity/activity.decorator.js';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { HeadMessageService } from './head-message.service.js';

/** The head teacher's message shown on the school site (public read, admin write). */
@Controller('head-message')
export class HeadMessageController {
  constructor(private readonly headMessage: HeadMessageService) {}

  @Get()
  find(@SchoolId() schoolId: number) {
    return this.headMessage.find(schoolId);
  }

  @Put()
  @Activity('documents', 'changed', 'Changed the message from the head')
  @UseGuards(Auth('admin'))
  update(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(updateHeadMessageSchema)) dto: UpdateHeadMessageData,
  ) {
    return this.headMessage.update(schoolId, dto);
  }
}
