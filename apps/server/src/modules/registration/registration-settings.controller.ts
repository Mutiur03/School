import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { registrationNoticeUploadSchema } from '@school/shared-schemas';
import { Activity, NoActivity } from '../../common/activity/activity.decorator.js';
import { programText } from '../../common/activity/targets.js';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import type { RegistrationProgram } from './programs/registration-program.js';
import { ProgramPipe } from './programs/registration-program.registry.js';
import { RegistrationSettingsService } from './registration-settings.service.js';

/** `/api/registration-settings/:program`: one settings row per school and year. Reading is public (the form needs it). */
@Controller('registration-settings/:program')
export class RegistrationSettingsController {
  constructor(private readonly settings: RegistrationSettingsService) {}

  @Get()
  findOne(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Query() query: Record<string, string>,
  ) {
    return this.settings.findOne(schoolId, program, query);
  }

  @Get('years')
  years(@SchoolId() schoolId: number, @Param('program', ProgramPipe) program: RegistrationProgram) {
    return this.settings.years(schoolId, program);
  }

  /** Create or update the year's row (idempotent), hence PUT. */
  @Put()
  @Activity('registration', 'changed', 'Changed the registration settings', { detail: programText })
  @UseGuards(Auth('admin'))
  upsert(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Body() body: unknown,
  ) {
    return this.settings.upsert(
      schoolId,
      program,
      new ZodBodyPipe(program.schemas.settings).transform(body),
    );
  }

  @Delete('notice')
  @Activity('registration', 'deleted', 'Deleted the registration notice', { detail: programText })
  @UseGuards(Auth('admin'))
  removeNotice(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Query() query: Record<string, string>,
  ) {
    return this.settings.removeNotice(schoolId, program, query);
  }

  @Post('notice-upload-url')
  @NoActivity('upload link')
  @HttpCode(200)
  @UseGuards(Auth('admin'))
  noticeUploadUrl(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Body(new ZodBodyPipe(registrationNoticeUploadSchema))
    body: { filename: string; filetype: string },
  ) {
    return this.settings.noticeUploadUrl(schoolId, program, body);
  }
}
