import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  addTeachersSchema,
  changeTeacherPasswordSchema,
  rotateTeachersPasswordsBulkRequestSchema,
  teacherEmailCheckSchema,
  teacherFormSchema,
  type AddTeachersData,
  type ChangeTeacherPasswordData,
  type TeacherEmailCheckData,
  type TeacherFormSchemaData,
} from '@school/shared-schemas';
import { toPublicTeacherProfile } from '@/utils/publicPersonnelDto.util.js';
import { Activity, NoActivity } from '../../common/activity/activity.decorator.js';
import { count, names, of } from '../../common/activity/targets.js';
import { Auth, OptionalAuth } from '../../common/auth.guard.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import type { AuthUser } from '../../common/current-user.decorator.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { R2KeyDto, UploadUrlQueryDto } from '../../common/upload-url.dto.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { TeacherQueryDto } from './dto/teacher-query.dto.js';
import { TeacherService } from './teacher.service.js';

const toPublic = (row: unknown) => toPublicTeacherProfile(row as Record<string, unknown>);
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** A teacher may only touch their own photo/signature; admins any. */
const assertOwnOrAdmin = (user: AuthUser, id: number, what: 'image' | 'signature') => {
  if (user.role === 'teacher' && user.id !== id) {
    throw new ForbiddenException(`You can only update your own ${what}`);
  }
};

/** Teacher directory. Public list (admins see full rows), admin CRUD, photo/signature, passwords. */
@Controller('teachers')
export class TeacherController {
  constructor(private readonly teachers: TeacherService) {}

  @Get()
  @UseGuards(OptionalAuth())
  async findAll(
    @SchoolId() schoolId: number,
    @Query() query: TeacherQueryDto,
    @CurrentUser() user?: AuthUser,
  ) {
    const isAdmin = user?.role === 'admin';
    if (query.page !== undefined || query.limit !== undefined || query.search?.trim()) {
      const result = await this.teachers.findPaginated(schoolId, {
        page: query.page ?? NaN,
        limit: query.limit ?? NaN,
        search: query.search,
      });
      return isAdmin ? result : { ...result, data: result.data.map(toPublic) };
    }
    const rows = await this.teachers.findAll(schoolId);
    return isAdmin ? rows : rows.map(toPublic);
  }

  @Post()
  @Activity('teachers', 'added', 'Added teachers', {
    detail: ({ body }) => names(body.teachers, 'teacher'),
  })
  @UseGuards(Auth('admin'))
  async create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(addTeachersSchema)) dto: AddTeachersData,
  ) {
    const result = await this.teachers.create(schoolId, dto.teachers);
    return {
      teachers: result.data,
      inserted_count: result.inserted_count,
      excelBuffer: result.excelBuffer.toString('base64'),
      // Shown once in the app ("Signs in with … Password …"); never stored in plain text.
      credentials: result.credentials,
    };
  }

  /** Which emails a new teacher can't use here (already taken, removed teachers included). */
  @Post('email-check')
  @NoActivity('a check')
  @UseGuards(Auth('admin'))
  checkEmails(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(teacherEmailCheckSchema)) dto: TeacherEmailCheckData,
  ) {
    return this.teachers.checkEmails(schoolId, dto.emails);
  }

  /**
   * Bulk reset: new passwords for the listed teachers, answered as an .xlsx. With `?format=json`
   * the answer is `{ teachers: [{ id, name, email, designation, password }], excelBuffer }`
   * (base64), so the app can show a single password once.
   */
  @Post('password-rotations')
  @Activity('teachers', 'changed', 'Reset teacher passwords', {
    detail: ({ body }) => count(body.teacherIds?.length, 'teacher'),
  })
  @UseGuards(Auth('admin'))
  async rotatePasswords(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(rotateTeachersPasswordsBulkRequestSchema)) dto: { teacherIds: number[] },
    @Query('format') format?: string,
  ) {
    const { excelBuffer: buffer, credentials } = await this.teachers.rotatePasswords(schoolId, [
      ...new Set(dto.teacherIds),
    ]);
    if (format === 'json') {
      return { teachers: credentials, excelBuffer: buffer.toString('base64') };
    }
    return new StreamableFile(buffer, {
      type: XLSX_TYPE,
      disposition: 'attachment; filename="rotated_passwords.xlsx"',
    });
  }

  @Put('me/password')
  @Activity('sign_in', 'changed', 'Changed their own password')
  @UseGuards(Auth('teacher'))
  changePassword(
    @SchoolId() schoolId: number,
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(changeTeacherPasswordSchema)) dto: ChangeTeacherPasswordData,
  ) {
    return this.teachers.changePassword(schoolId, user.id, dto);
  }

  @Patch(':id')
  @Activity('teachers', 'changed', 'Changed a teacher', { target: of.teacher })
  @UseGuards(Auth('admin'))
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(teacherFormSchema)) dto: TeacherFormSchemaData,
  ) {
    return this.teachers.update(schoolId, id, dto);
  }

  @Delete(':id')
  @Activity('teachers', 'deleted', 'Deleted a teacher', { target: of.teacher })
  @UseGuards(Auth('admin'))
  remove(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.teachers.remove(schoolId, id);
  }

  @Get(':id/image/upload-url')
  @UseGuards(Auth('admin', 'teacher'))
  imageUploadUrl(
    @SchoolId() schoolId: number,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Query() q: UploadUrlQueryDto,
  ) {
    assertOwnOrAdmin(user, id, 'image');
    return this.teachers.getPresignedUploadUrl(schoolId, id, 'image', q.filename, q.contentType);
  }

  @Put(':id/image')
  @Activity('teachers', 'changed', 'Changed a teacher photo', { target: of.teacher })
  @UseGuards(Auth('admin', 'teacher'))
  saveImage(
    @SchoolId() schoolId: number,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: R2KeyDto,
  ) {
    assertOwnOrAdmin(user, id, 'image');
    return this.teachers.saveImage(schoolId, id, dto.key);
  }

  @Delete(':id/image')
  @Activity('teachers', 'deleted', 'Deleted a teacher photo', { target: of.teacher })
  @UseGuards(Auth('admin', 'teacher'))
  removeImage(
    @SchoolId() schoolId: number,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    assertOwnOrAdmin(user, id, 'image');
    return this.teachers.saveImage(schoolId, id, null);
  }

  @Get(':id/signature/upload-url')
  @UseGuards(Auth('admin', 'teacher'))
  signatureUploadUrl(
    @SchoolId() schoolId: number,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Query() q: UploadUrlQueryDto,
  ) {
    assertOwnOrAdmin(user, id, 'signature');
    return this.teachers.getPresignedUploadUrl(
      schoolId,
      id,
      'signature',
      q.filename,
      q.contentType,
    );
  }

  @Put(':id/signature')
  @Activity('teachers', 'changed', 'Changed a teacher signature', { target: of.teacher })
  @UseGuards(Auth('admin', 'teacher'))
  saveSignature(
    @SchoolId() schoolId: number,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: R2KeyDto,
  ) {
    assertOwnOrAdmin(user, id, 'signature');
    return this.teachers.saveSignature(schoolId, id, dto.key);
  }

  @Delete(':id/signature')
  @Activity('teachers', 'deleted', 'Deleted a teacher signature', { target: of.teacher })
  @UseGuards(Auth('admin', 'teacher'))
  removeSignature(
    @SchoolId() schoolId: number,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    assertOwnOrAdmin(user, id, 'signature');
    return this.teachers.saveSignature(schoolId, id, null);
  }
}
