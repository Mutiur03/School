import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  StreamableFile,
} from '@nestjs/common';
import {
  certificateApplicationSchema,
  type CertificateApplicationData,
} from '@school/shared-schemas';
import { Activity } from '../../common/activity/activity.decorator.js';
import { line, of } from '../../common/activity/targets.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { UpdateApplicationStatusDto } from './dto/update-application-status.dto.js';
import { CertificateApplicationService } from './certificate-application.service.js';

const body = new ZodBodyPipe(certificateApplicationSchema);

// Public (no login): the record's random UUID is the access key. No search.
@Controller('certificate-applications')
export class CertificateApplicationController {
  constructor(private readonly applications: CertificateApplicationService) {}

  @Post()
  @Activity('certificates', 'added', 'Applied for a certificate', {
    detail: ({ body }) => line(body.student_name_bn, body.exam, body.passing_year),
  })
  create(@SchoolId() schoolId: number, @Body(body) dto: CertificateApplicationData) {
    return this.applications.create(schoolId, dto);
  }

  @Get(':id')
  findOne(@SchoolId() schoolId: number, @Param('id', ParseUUIDPipe) id: string) {
    return this.applications.findOne(schoolId, id);
  }

  /** The whole form is sent again (the form always has every field). */
  @Patch(':id')
  @Activity('certificates', 'changed', 'Changed a certificate application', {
    target: of.certificateApplication,
  })
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(body) dto: CertificateApplicationData,
  ) {
    return this.applications.update(schoolId, id, dto);
  }

  /** Self-confirm only (pending → approved). Unlock is admin-only. */
  @Patch(':id/status')
  @Activity('certificates', 'changed', 'Changed the status of a certificate application', {
    target: of.certificateApplication,
  })
  updateStatus(
    @SchoolId() schoolId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateApplicationStatusDto,
  ) {
    return this.applications.updateStatus(schoolId, id, dto.status);
  }

  @Get(':id/pdf')
  @Header('Cache-Control', 'no-store')
  async findPdf(@SchoolId() schoolId: number, @Param('id', ParseUUIDPipe) id: string) {
    const { buffer, name } = await this.applications.generatePdf(schoolId, id);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `inline; filename="Application_${name}.pdf"`,
    });
  }
}
