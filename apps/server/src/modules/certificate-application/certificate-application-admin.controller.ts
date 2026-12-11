import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { ListApplicationDto } from './dto/list-application.dto.js';
import { UpdateApplicationStatusDto } from './dto/update-application-status.dto.js';
import { CertificateApplicationService } from './certificate-application.service.js';

/** Staff view of the public academic transcript / certificate applications. */
@Controller('admin/certificate-applications')
@UseGuards(Auth('admin'))
export class CertificateApplicationAdminController {
  constructor(private readonly applications: CertificateApplicationService) {}

  @Get()
  findAll(@SchoolId() schoolId: number, @Query() query: ListApplicationDto) {
    return this.applications.findAllForAdmin(schoolId, query);
  }

  /** Approve or unlock (mark pending so the applicant can edit again). */
  @Patch(':id/status')
  updateStatus(
    @SchoolId() schoolId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateApplicationStatusDto,
  ) {
    return this.applications.updateStatus(schoolId, id, dto.status, { asAdmin: true });
  }

  /** Any status; pending is stamped. */
  @Get(':id/pdf')
  @Header('Cache-Control', 'no-store')
  async findPdf(@SchoolId() schoolId: number, @Param('id', ParseUUIDPipe) id: string) {
    const { buffer, name } = await this.applications.generatePdf(schoolId, id, { asAdmin: true });
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `inline; filename="Application_${name}.pdf"`,
    });
  }

  @Delete(':id')
  remove(@SchoolId() schoolId: number, @Param('id', ParseUUIDPipe) id: string) {
    return this.applications.remove(schoolId, id);
  }
}
