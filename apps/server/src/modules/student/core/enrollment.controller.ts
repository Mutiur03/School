import { Body, Controller, Param, ParseIntPipe, Patch, UseGuards } from '@nestjs/common';
import { updateAcademicSchema } from '@school/shared-schemas';
import type { z } from 'zod';
import { Auth } from '../../../common/auth.guard.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';
import { EnrollmentService } from './enrollment.service.js';

@Controller('enrollments')
export class EnrollmentController {
  constructor(private readonly enrollments: EnrollmentService) {}

  /** Class / section / roll / group / year of one enrollment (admin). */
  @Patch(':id')
  @UseGuards(Auth('admin'))
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(updateAcademicSchema)) body: z.infer<typeof updateAcademicSchema>,
  ) {
    return this.enrollments.update(schoolId, id, body);
  }
}
