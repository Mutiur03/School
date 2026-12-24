import { Body, Controller, Post, Res, StreamableFile, UseGuards } from '@nestjs/common';
import type { NodeResponse as Response } from '@nestjs/platform-node';
import { addStudentsRequestSchema } from '@school/shared-schemas';
import type { z } from 'zod';
import { Activity } from '../../../common/activity/activity.decorator.js';
import { names } from '../../../common/activity/targets.js';
import { Auth } from '../../../common/auth.guard.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import { XLSX_MIME } from '../student.shared.js';
import { StudentImportService } from './student-import.service.js';

@Controller('students')
export class StudentImportController {
  constructor(private readonly imports: StudentImportService) {}

  /** Admit up to 500 students; answers 201 with the `.xlsx` of their new logins. */
  @Post()
  @Activity('students', 'added', 'Added students', {
    detail: ({ body }) => names(body.students, 'student'),
  })
  @UseGuards(Auth('admin'))
  async create(
    @SchoolId() schoolId: number,
    @Body(new ZodBodyPipe(addStudentsRequestSchema)) body: z.infer<typeof addStudentsRequestSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { excelBuffer, createdCount, requestedCount } = await this.imports.addStudents(
      schoolId,
      body.students,
    );
    res.setHeader('X-Students-Created', String(createdCount));
    res.setHeader('X-Students-Requested', String(requestedCount));
    return new StreamableFile(excelBuffer, {
      type: XLSX_MIME,
      disposition: 'attachment; filename=students_credentials.xlsx',
    });
  }
}
