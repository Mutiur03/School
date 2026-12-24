import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  deleteStudentsBulkRequestSchema,
  studentImageSchema,
  updateStudentSchema,
} from '@school/shared-schemas';
import type { z } from 'zod';
import { Activity } from '../../../common/activity/activity.decorator.js';
import { count, of } from '../../../common/activity/targets.js';
import { Auth } from '../../../common/auth.guard.js';
import { CurrentUser } from '../../../common/current-user.decorator.js';
import type { AuthUser } from '../../../common/current-user.decorator.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { UploadUrlQueryDto } from '../../../common/upload-url.dto.js';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import {
  AttendanceOverviewQueryDto,
  ProfileQueryDto,
  StudentAttendanceQueryDto,
  StudentQueryDto,
  toListFilters,
} from '../dto/student-query.dto.js';
import { StudentPhotoService } from './student-photo.service.js';
import { StudentService } from './student.service.js';

/** Student roster, profile, attendance, personal-field updates and photo. */
@Controller('students')
export class StudentController {
  constructor(
    private readonly students: StudentService,
    private readonly photos: StudentPhotoService,
  ) {}

  /** Admin/teacher: the year's roster. Any filter/page switches to `{ data, meta }`. */
  @Get()
  @UseGuards(Auth('admin', 'teacher'))
  findAll(@SchoolId() schoolId: number, @Query() query: StudentQueryDto) {
    const filters = toListFilters(query);
    const paginated =
      [query.page, query.limit, query.roll, query.sort].some((v) => v !== undefined) ||
      [query.search, query.section, query.religion, query.group, query.status].some((v) =>
        v?.trim(),
      ) ||
      filters.stipendOnly ||
      !!filters.result ||
      [filters.levels, filters.sections, filters.groups, filters.fourthSubjects].some(
        (l) => l?.length,
      );
    if (paginated) return this.students.getStudentsPaginated(schoolId, { ...query, ...filters });
    return query.level === undefined
      ? this.students.getStudents(schoolId, query.year)
      : this.students.getClassStudents(schoolId, query.year, query.level);
  }

  @Get('attendance-overview')
  @UseGuards(Auth('admin', 'teacher'))
  attendanceOverview(@SchoolId() schoolId: number, @Query() query: AttendanceOverviewQueryDto) {
    return this.students.getAttendanceOverview(schoolId, query);
  }

  @Get('alumni')
  @UseGuards(Auth('admin'))
  alumni(@SchoolId() schoolId: number) {
    return this.students.getAlumni(schoolId);
  }

  // `me` routes come before `:id` so "me" is never parsed as an id.
  @Get('me')
  @UseGuards(Auth('student'))
  me(@SchoolId() schoolId: number, @CurrentUser() user: AuthUser, @Query() query: ProfileQueryDto) {
    return this.students.getStudentProfile(schoolId, user.id, query.year);
  }

  @Get('me/attendance')
  @UseGuards(Auth('student'))
  myAttendance(
    @SchoolId() schoolId: number,
    @CurrentUser() user: AuthUser,
    @Query() query: StudentAttendanceQueryDto,
  ) {
    return this.students.getStudentAttendance(schoolId, user.id, query);
  }

  @Get(':id/attendance')
  @UseGuards(Auth('admin', 'teacher'))
  attendance(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: StudentAttendanceQueryDto,
  ) {
    return this.students.getStudentAttendance(schoolId, id, query);
  }

  /** Personal fields; `available: false/true` issues a transfer certificate / reactivates. */
  @Patch(':id')
  @Activity('students', 'changed', 'Changed a student', { target: of.student })
  @UseGuards(Auth('admin'))
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(updateStudentSchema)) body: z.infer<typeof updateStudentSchema>,
  ) {
    return this.students.update(schoolId, id, body);
  }

  @Delete(':id')
  @Activity('students', 'deleted', 'Deleted a student', { target: of.student })
  @UseGuards(Auth('admin'))
  async remove(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    await this.students.remove(schoolId, id);
  }

  @Delete()
  @Activity('students', 'deleted', 'Deleted students', {
    detail: ({ body }) => count(body.studentIds?.length, 'student'),
  })
  @UseGuards(Auth('admin'))
  async removeMany(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(deleteStudentsBulkRequestSchema))
    body: z.infer<typeof deleteStudentsBulkRequestSchema>,
  ) {
    return { deletedCount: await this.students.removeMany(schoolId, body.studentIds) };
  }

  @Get(':id/image/upload-url')
  @UseGuards(Auth('admin'))
  imageUploadUrl(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: UploadUrlQueryDto,
  ) {
    return this.photos.getUploadUrl(schoolId, id, query.filename, query.contentType);
  }

  @Put(':id/image')
  @Activity('students', 'changed', 'Changed a student photo', { target: of.student })
  @UseGuards(Auth('admin'))
  saveImage(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(studentImageSchema)) body: z.infer<typeof studentImageSchema>,
  ) {
    return this.photos.save(schoolId, id, body.key);
  }

  @Delete(':id/image')
  @Activity('students', 'deleted', 'Deleted a student photo', { target: of.student })
  @UseGuards(Auth('admin'))
  removeImage(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.photos.save(schoolId, id, null);
  }
}
