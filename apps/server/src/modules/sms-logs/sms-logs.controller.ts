import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Activity } from '../../common/activity/activity.decorator.js';
import { classText, count } from '../../common/activity/targets.js';
import { Auth } from '../../common/auth.guard.js';
import { Limit } from '../../common/throttle.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import type { AuthUser } from '../../common/current-user.decorator.js';
import { smsSenderOf } from '../sms-sends/sms-sender.js';
import {
  BulkSmsDto,
  RecipientCountQueryDto,
  RetrySmsDto,
  SmsLogIdsDto,
  SmsLogsQueryDto,
  UsageQueryDto,
} from './dto/sms-logs.dto.js';
import { BULK_RULE_ERRORS, SmsLogsService } from './sms-logs.service.js';

/** The shared service returns `{ status, body }`; non-2xx become exceptions, 2xx bodies are the data. */
const unwrap = <R extends { status: number; body: unknown }>(result: R): R['body'] => {
  if (result.status >= 400) {
    const body = result.body as { error?: string; message?: string };
    throw new HttpException(body.error ?? body.message ?? 'Request failed', result.status);
  }
  return result.body;
};

/** SMS logs, usage and bulk sends (admin). Static service: shared with Express attendance. */
@Controller('sms')
@UseGuards(Auth('admin'))
export class SmsLogsController {
  @Get('logs')
  findLogs(@Query() query: SmsLogsQueryDto, @CurrentUser() user: AuthUser) {
    return SmsLogsService.getSmsLogs(query, user);
  }

  @Delete('logs')
  @Activity('sms', 'deleted', 'Deleted SMS history', {
    detail: ({ body }) => count(body.ids?.length, 'text'),
  })
  async removeLogs(@Body() dto: SmsLogIdsDto) {
    return unwrap(await SmsLogsService.deleteSmsLogs(dto.ids));
  }

  @Post('logs/retries')
  @Activity('sms', 'sent', 'Sent failed texts again', {
    detail: ({ body }) => (body.ids?.length ? count(body.ids.length, 'text') : null),
  })
  async retry(@Body() dto: RetrySmsDto) {
    return unwrap(
      dto.allFailed
        ? await SmsLogsService.retryAllFailed(dto)
        : await SmsLogsService.retrySms(dto.ids!),
    );
  }

  @Get('usage')
  async usage(@Query() query: UsageQueryDto) {
    return unwrap(await SmsLogsService.getSmsUsageStats(query.days ?? 30));
  }

  @Post('bulk-messages')
  @Activity('sms', 'sent', 'Texted guardians', {
    detail: ({ body }) => (body.classNames ?? []).map((n: unknown) => classText(n)).join(', '),
  })
  @Limit('sms')
  async sendBulk(@Body() dto: BulkSmsDto, @CurrentUser() user: AuthUser) {
    try {
      return await SmsLogsService.sendBulkSmsByClass(
        dto.classNames,
        dto.message,
        undefined,
        undefined,
        smsSenderOf(user),
      );
    } catch (error) {
      if (error instanceof Error && BULK_RULE_ERRORS.includes(error.message)) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @Get('recipient-counts')
  recipientCounts(@Query() query: RecipientCountQueryDto) {
    return SmsLogsService.getStudentCountByClasses(query.classes, query.sections);
  }
}
