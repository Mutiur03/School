import { Body, Controller, Delete, Get, Post, Put, UseGuards } from '@nestjs/common';
import { admissionNoticeUploadSchema, admissionSettingsSchema } from '@school/shared-schemas';
import type { AdmissionNoticeUploadData, AdmissionSettingsData } from '@school/shared-schemas';
import { Activity, NoActivity } from '../../../common/activity/activity.decorator.js';
import { Auth } from '../../../common/auth.guard.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import { AdmissionSettingsService } from './admission-settings.service.js';

/** Admission settings (one row per school): public read, admin write. */
@Controller('admission-settings')
export class AdmissionSettingsController {
  constructor(private readonly settings: AdmissionSettingsService) {}

  @Get()
  find(@SchoolId() schoolId: number) {
    return this.settings.find(schoolId);
  }

  @Put()
  @Activity('admission', 'changed', 'Changed the admission settings', {
    detail: ({ body }) => body.admission_year && String(body.admission_year),
  })
  @UseGuards(Auth('admin'))
  upsert(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(admissionSettingsSchema)) body: AdmissionSettingsData,
  ) {
    return this.settings.upsert(schoolId, body);
  }

  @Delete('notice')
  @Activity('admission', 'deleted', 'Deleted the admission notice')
  @UseGuards(Auth('admin'))
  removeNotice(@SchoolId() schoolId: number) {
    return this.settings.removeNotice(schoolId);
  }

  @Post('upload-url')
  @NoActivity('upload link')
  @UseGuards(Auth('admin'))
  uploadUrl(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(admissionNoticeUploadSchema)) body: AdmissionNoticeUploadData,
  ) {
    return this.settings.getNoticeUploadUrl(schoolId, body);
  }
}
