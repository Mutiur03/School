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
  admissionResultCreateSchema,
  admissionResultMultipartCompleteSchema,
  admissionResultMultipartSignSchema,
  admissionResultUpdateSchema,
  admissionResultUploadRequestSchema,
} from '@school/shared-schemas';
import type {
  AdmissionResultCreateData,
  AdmissionResultMultipartCompleteData,
  AdmissionResultMultipartSignData,
  AdmissionResultUpdateData,
  AdmissionResultUploadRequestData,
} from '@school/shared-schemas';
import { Activity, NoActivity } from '../../../common/activity/activity.decorator.js';
import { line, of } from '../../../common/activity/targets.js';
import { Auth } from '../../../common/auth.guard.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import { AdmissionResultService } from './admission-result.service.js';
import { AdmissionResultQueryDto } from './dto/admission-result-query.dto.js';

/** Admission result lists (merit / waiting PDFs per class + year): public read, admin write. */
@Controller('admission-results')
export class AdmissionResultController {
  constructor(private readonly results: AdmissionResultService) {}

  @Get()
  findAll(@SchoolId() schoolId: number, @Query() query: AdmissionResultQueryDto) {
    return this.results.findAll(schoolId, query);
  }

  @Get(':id')
  findOne(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.results.findOne(schoolId, id);
  }

  @Post()
  @Activity('admission', 'added', 'Added an admission result', {
    detail: ({ body }) => line(body.class_name, body.admission_year),
  })
  @UseGuards(Auth('admin'))
  create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(admissionResultCreateSchema)) body: AdmissionResultCreateData,
  ) {
    return this.results.create(schoolId, body);
  }

  @Patch(':id')
  @Activity('admission', 'changed', 'Changed an admission result', { target: of.admissionResult })
  @UseGuards(Auth('admin'))
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(admissionResultUpdateSchema)) body: AdmissionResultUpdateData,
  ) {
    return this.results.update(schoolId, id, body);
  }

  @Delete(':id')
  @Activity('admission', 'deleted', 'Deleted an admission result', { target: of.admissionResult })
  @UseGuards(Auth('admin'))
  async remove(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    await this.results.remove(schoolId, id);
  }

  @Post('upload-urls')
  @NoActivity('upload link')
  @UseGuards(Auth('admin'))
  createUploadUrls(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(admissionResultUploadRequestSchema))
    body: AdmissionResultUploadRequestData,
  ) {
    return this.results.createUploadUrls(schoolId, body);
  }

  @Post('multipart/part-urls')
  @NoActivity('upload link')
  @UseGuards(Auth('admin'))
  createPartUrl(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(admissionResultMultipartSignSchema))
    body: AdmissionResultMultipartSignData,
  ) {
    return this.results.createPartUrl(schoolId, body);
  }

  @Post('multipart/completions')
  @NoActivity('part of an upload')
  @UseGuards(Auth('admin'))
  completeMultipart(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(admissionResultMultipartCompleteSchema))
    body: AdmissionResultMultipartCompleteData,
  ) {
    return this.results.completeMultipart(schoolId, body);
  }
}
