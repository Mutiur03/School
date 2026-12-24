import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { Activity } from '../../common/activity/activity.decorator.js';
import { line, of } from '../../common/activity/targets.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { CertificateService } from './certificate.service.js';
import { CreateCertificateDto } from './dto/create-certificate.dto.js';
import { FindCertificateDto } from './dto/find-certificate.dto.js';
import { UpdateCertificateDto } from './dto/update-certificate.dto.js';
import { UpdateCertificateStatusDto } from './dto/update-certificate-status.dto.js';

// Public (no login): the record's random UUID, or year + mobile + DOB for lookup, is the access key.
@Controller('certificates')
export class CertificateController {
  constructor(private readonly certificates: CertificateService) {}

  @Get()
  findAll(@SchoolId() schoolId: number, @Query() query: FindCertificateDto) {
    return this.certificates.findAll(schoolId, query);
  }

  @Post()
  @Activity('certificates', 'added', 'Asked for a certificate', {
    detail: ({ body }) => line(body.student_name_en, body.exam, body.passing_year),
  })
  create(@SchoolId() schoolId: number, @Body() dto: CreateCertificateDto) {
    return this.certificates.create(schoolId, dto);
  }

  @Get(':id')
  findOne(@SchoolId() schoolId: number, @Param('id', ParseUUIDPipe) id: string) {
    return this.certificates.findOne(schoolId, id);
  }

  @Patch(':id')
  @Activity('certificates', 'changed', 'Changed a certificate', { target: of.certificate })
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCertificateDto,
  ) {
    return this.certificates.update(schoolId, id, dto);
  }

  /** Self-confirm only (pending → approved). Unlock is admin-only. */
  @Patch(':id/status')
  @Activity('certificates', 'changed', 'Changed the status of a certificate', {
    target: of.certificate,
  })
  updateStatus(
    @SchoolId() schoolId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCertificateStatusDto,
  ) {
    return this.certificates.updateStatus(schoolId, id, dto.status);
  }

  @Get(':id/pdf')
  @Header('Cache-Control', 'no-store')
  async findPdf(@SchoolId() schoolId: number, @Param('id', ParseUUIDPipe) id: string) {
    const { buffer, name } = await this.certificates.generatePdf(schoolId, id);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `inline; filename="Certificate_${name}.pdf"`,
    });
  }
}
