import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  createNoticeSchema,
  noticeTextsSchema,
  updateNoticeSchema,
  type CreateNoticeData,
  type NoticeTextsData,
  type UpdateNoticeData,
} from '@school/shared-schemas';
import { Activity } from '../../common/activity/activity.decorator.js';
import { of } from '../../common/activity/targets.js';
import { Auth, OptionalAuth } from '../../common/auth.guard.js';
import { Limit } from '../../common/throttle.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import type { AuthUser } from '../../common/current-user.decorator.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { UploadUrlQueryDto } from '../../common/upload-url.dto.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { NoticeQueryDto } from './dto/notice-query.dto.js';
import { NoticeService } from './notice.service.js';

/**
 * Notices: the list is public (the website sees published public notices; a signed-in reader
 * also sees app-only ones meant for them; admins see all, scheduled ones too). Admin CRUD; the
 * PDF goes straight to R2 via `upload-url`. `texts` texts guardians about a published notice.
 */
@Controller('notices')
export class NoticeController {
  constructor(private readonly notices: NoticeService) {}

  @Get()
  @UseGuards(OptionalAuth())
  findAll(
    @SchoolId() schoolId: number,
    @Query() query: NoticeQueryDto,
    @CurrentUser() user?: AuthUser,
  ) {
    const viewer = user ? { role: String(user.role), id: Number(user.id) } : null;
    return this.notices.getNotices(query.limit, schoolId, viewer);
  }

  @Get('upload-url')
  @UseGuards(Auth('admin'))
  uploadUrl(@Query() query: UploadUrlQueryDto) {
    return this.notices.getPresignedUploadUrl(query.filename, query.contentType);
  }

  @Post()
  @Activity('notices', 'added', 'Added a notice', { detail: ({ body }) => body.title })
  @UseGuards(Auth('admin'))
  create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(createNoticeSchema)) dto: CreateNoticeData,
  ) {
    return this.notices.createNotice(dto, schoolId);
  }

  @Patch(':id')
  @Activity('notices', 'changed', 'Changed a notice', { target: of.notice })
  @UseGuards(Auth('admin'))
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(updateNoticeSchema)) dto: UpdateNoticeData,
  ) {
    return this.notices.updateNotice(id, dto, schoolId);
  }

  @Delete(':id')
  @Activity('notices', 'deleted', 'Deleted a notice', { target: of.notice })
  @UseGuards(Auth('admin'))
  async remove(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    await this.notices.deleteNotice(id, schoolId);
  }

  @Get(':id/texts')
  @UseGuards(Auth('admin'))
  texted(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.notices.textRecipients(id, schoolId);
  }

  @Post(':id/texts')
  @Activity('sms', 'sent', 'Texted a notice to guardians', { target: of.notice })
  @Limit('sms')
  @UseGuards(Auth('admin'))
  text(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(noticeTextsSchema)) dto: NoticeTextsData,
  ) {
    return this.notices.textGuardians(id, dto, schoolId);
  }
}
