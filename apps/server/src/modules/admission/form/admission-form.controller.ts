import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Logger,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  admissionFormSchema,
  admissionFormStatusSchema,
  admissionLookupSchema,
  admissionPhotoUploadSchema,
} from '@school/shared-schemas';
import type {
  AdmissionFormData,
  AdmissionFormStatusData,
  AdmissionLookupData,
  AdmissionPhotoUploadData,
} from '@school/shared-schemas';
import { Activity, NoActivity } from '../../../common/activity/activity.decorator.js';
import { line, applicant } from '../../../common/activity/targets.js';
import { Auth, OptionalAuth } from '../../../common/auth.guard.js';
import { CurrentUser } from '../../../common/current-user.decorator.js';
import type { AuthUser } from '../../../common/current-user.decorator.js';
import { pdfFile } from '../../../common/pdf-file.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { Limit } from '../../../common/throttle.js';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import { AdmissionFormPdfService } from './admission-form-pdf.service.js';
import { AdmissionFormService } from './admission-form.service.js';
import { AdmissionFormQueryDto } from './dto/admission-form-query.dto.js';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Admission forms. Applicants use the public routes (create, upload-url, lookup, read/PDF/edit/confirm
 * their own form by its unguessable id) without logging in; listing, export and delete are admin.
 */
@Controller('admission-forms')
export class AdmissionFormController {
  private readonly logger = new Logger(AdmissionFormController.name);

  constructor(
    private readonly forms: AdmissionFormService,
    private readonly pdf: AdmissionFormPdfService,
  ) {}

  @Post('upload-url')
  @NoActivity('upload link')
  @Limit('publicForm')
  uploadUrl(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(admissionPhotoUploadSchema)) body: AdmissionPhotoUploadData,
  ) {
    return this.forms.getPhotoUploadUrl(schoolId, body);
  }

  @Post()
  @Activity('admission', 'added', 'Sent an admission form', {
    detail: ({ body }) => line(body.student_name_en, body.admission_class),
  })
  @Limit('publicForm')
  create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(admissionFormSchema)) body: AdmissionFormData,
  ) {
    return this.forms.create(schoolId, body);
  }

  @Post('lookup')
  @NoActivity('a lookup')
  @Limit('publicForm')
  @HttpCode(200)
  lookup(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(admissionLookupSchema)) body: AdmissionLookupData,
  ) {
    return this.forms.lookup(schoolId, body);
  }

  @Get()
  @UseGuards(Auth('admin'))
  findAll(@SchoolId() schoolId: number, @Query() query: AdmissionFormQueryDto) {
    return this.forms.findAll(schoolId, query);
  }

  @Get('excel')
  @UseGuards(Auth('admin'))
  async exportExcel(@SchoolId() schoolId: number, @Query() query: AdmissionFormQueryDto) {
    const buffer = await this.forms.exportExcel(schoolId, query);
    return new StreamableFile(buffer, {
      type: XLSX_TYPE,
      disposition: `attachment; filename="admissions_export_${new Date().toISOString().slice(0, 10)}.xlsx"`,
    });
  }

  @Get('photos')
  @UseGuards(Auth('admin'))
  async exportPhotos(@SchoolId() schoolId: number, @Query() query: AdmissionFormQueryDto) {
    const { archive, fileName } = await this.forms.exportPhotosZip(schoolId, query.admission_year);
    return new StreamableFile(archive, {
      type: 'application/zip',
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  @Get(':id')
  findOne(@SchoolId() schoolId: number, @Param('id', ParseUUIDPipe) id: string) {
    return this.forms.findOne(schoolId, id);
  }

  @Get(':id/pdf')
  @Limit('publicPdf')
  async findPdf(
    @SchoolId() schoolId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('preview') preview?: string,
  ) {
    const form = await this.forms.findOne(schoolId, id);
    return pdfFile(await this.pdf.file(form, preview === '1'), `admission-${id}.pdf`);
  }

  @Patch(':id')
  @Activity('admission', 'changed', 'Changed an admission form', { target: applicant })
  @UseGuards(OptionalAuth())
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(admissionFormSchema)) body: AdmissionFormData,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.forms.update(schoolId, id, body, user?.role === 'admin');
  }

  @Patch(':id/status')
  @Activity(
    'admission',
    'changed',
    ({ body }) =>
      body.status === 'approved'
        ? 'Approved an admission form'
        : 'Changed the status of an admission form',
    { target: applicant },
  )
  @UseGuards(OptionalAuth())
  async updateStatus(
    @SchoolId() schoolId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(admissionFormStatusSchema)) body: AdmissionFormStatusData,
    @CurrentUser() user?: AuthUser,
  ) {
    const form = await this.forms.setStatus(schoolId, id, body, user?.role === 'admin');
    // Keep the confirmed PDF now; if rendering fails, the first open makes it instead.
    if (form.status === 'approved' && !form.pdf_path) {
      await this.pdf.file(form).catch((err) => this.logger.warn(`admission PDF ${id}: ${err}`));
    }
    return form;
  }

  @Delete(':id')
  @Activity('admission', 'deleted', 'Deleted an admission form', { target: applicant })
  @UseGuards(Auth('admin'))
  async remove(@SchoolId() schoolId: number, @Param('id', ParseUUIDPipe) id: string) {
    await this.forms.remove(schoolId, id);
  }
}
