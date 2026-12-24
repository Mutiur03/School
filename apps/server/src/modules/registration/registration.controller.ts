import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { ZodTypeAny } from 'zod';
import { registrationLookupSchema, registrationPhotoUploadSchema } from '@school/shared-schemas';
import { Activity, NoActivity } from '../../common/activity/activity.decorator.js';
import { line, registrant, programText } from '../../common/activity/targets.js';
import { Auth, OptionalAuth } from '../../common/auth.guard.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import type { AuthUser } from '../../common/current-user.decorator.js';
import { pdfFile } from '../../common/pdf-file.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { Limit } from '../../common/throttle.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import type { RegistrationProgram } from './programs/registration-program.js';
import { ProgramPipe } from './programs/registration-program.registry.js';
import { RegistrationExportService } from './registration-export.service.js';
import { RegistrationService } from './registration.service.js';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The body schema depends on `:program`, so it is applied here instead of in a static `@Body(pipe)`. */
const parse = <T = any>(schema: ZodTypeAny, body: unknown): T =>
  new ZodBodyPipe(schema).transform(body) as T;

/**
 * `/api/registrations/:program/...` for class-6, class-8, class-9 and junior-scholarship.
 * Applicant routes (create, lookup, photo upload, view, edit while pending, self-confirm, PDF)
 * are public: the unguessable record id is the access key. Lists, exports and delete need an admin.
 */
@Controller('registrations/:program')
export class RegistrationController {
  constructor(
    private readonly registrations: RegistrationService,
    private readonly exports: RegistrationExportService,
  ) {}

  @Post()
  @Activity('registration', 'added', 'Sent a registration form', {
    detail: (c) => line(c.body.student_name_en, programText(c)),
  })
  @Limit('publicForm')
  create(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Body() body: unknown,
  ) {
    return this.registrations.create(schoolId, program, parse(program.schemas.form, body));
  }

  @Get()
  @UseGuards(Auth('admin'))
  findAll(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Query() query: Record<string, string>,
  ) {
    return this.registrations.findAll(schoolId, program, query);
  }

  @Post('photo-upload-url')
  @NoActivity('upload link')
  @Limit('publicForm')
  @HttpCode(200)
  photoUploadUrl(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Body(new ZodBodyPipe(registrationPhotoUploadSchema)) body: unknown,
  ) {
    return this.registrations.photoUploadUrl(schoolId, program, body);
  }

  @Post('lookup')
  @NoActivity('a lookup')
  @Limit('publicForm')
  @HttpCode(200)
  lookup(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Body(new ZodBodyPipe(registrationLookupSchema))
    body: { year: string; section: string; roll: string; phone: string },
  ) {
    return this.registrations.lookup(schoolId, program, body);
  }

  @Get('export')
  @UseGuards(Auth('admin'))
  async exportSheet(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Query() query: Record<string, string>,
  ) {
    const buffer = await this.exports.exportSheet(schoolId, program, query);
    return new StreamableFile(buffer, {
      type: XLSX_TYPE,
      disposition: `attachment; filename=${program.files.excel}`,
    });
  }

  @Get('export/photos')
  @UseGuards(Auth('admin'))
  async exportPhotos(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Query() query: Record<string, string>,
  ) {
    const { archive, filename } = await this.exports.exportPhotos(schoolId, program, query);
    return new StreamableFile(archive, {
      type: 'application/zip',
      disposition: `attachment; filename=${filename}`,
    });
  }

  @Get(':id')
  @UseGuards(OptionalAuth())
  findOne(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Param('id') id: string,
  ) {
    return this.registrations.findOne(schoolId, program, id);
  }

  @Get(':id/pdf')
  @Limit('publicPdf')
  @Header('Cache-Control', 'no-cache, no-store, must-revalidate')
  @Header('Pragma', 'no-cache')
  @Header('Expires', '0')
  async pdf(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Param('id') id: string,
    @Query('preview') preview?: string,
  ) {
    const result = await this.registrations.downloadPdf(schoolId, program, id, preview);
    if ('html' in result) {
      return new StreamableFile(Buffer.from(result.html), { type: 'text/html; charset=utf-8' });
    }
    const filename = `${program.files.pdfPrefix}_${result.studentName.replace(/\s+/g, '_')}.pdf`;
    return pdfFile(result.pdfBuffer, filename, result.isInlinePreview ? 'inline' : 'attachment');
  }

  /** Full-form replace (every field is required again), hence PUT rather than PATCH. */
  @Put(':id')
  @Activity('registration', 'changed', 'Changed a registration', { target: registrant })
  @UseGuards(OptionalAuth())
  update(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.registrations.update(
      schoolId,
      program,
      id,
      parse(program.schemas.form, body),
      user?.role === 'admin',
    );
  }

  @Patch(':id/status')
  @Activity(
    'registration',
    'changed',
    ({ body }) =>
      body.status === 'approved'
        ? 'Approved a registration'
        : 'Changed the status of a registration',
    { target: registrant },
  )
  @UseGuards(OptionalAuth())
  updateStatus(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() user?: AuthUser,
  ) {
    const { status } = parse<{ status: string }>(program.schemas.status, body);
    return this.registrations.updateStatus(schoolId, program, id, status, user?.role === 'admin');
  }

  @Delete(':id')
  @Activity('registration', 'deleted', 'Deleted a registration', { target: registrant })
  @UseGuards(Auth('admin'))
  remove(
    @SchoolId() schoolId: number,
    @Param('program', ProgramPipe) program: RegistrationProgram,
    @Param('id') id: string,
  ) {
    return this.registrations.remove(schoolId, program, id);
  }
}
