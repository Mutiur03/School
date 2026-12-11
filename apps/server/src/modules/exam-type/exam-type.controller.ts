import { Controller, Get, UseGuards } from '@nestjs/common';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { ExamTypeService } from './exam-type.service.js';

/** Tenant view: the exam types the super admin assigned to this school. */
@Controller('exam-types')
@UseGuards(Auth('admin'))
export class ExamTypeController {
  constructor(private readonly examTypes: ExamTypeService) {}

  @Get()
  findAll(@SchoolId() schoolId: number) {
    return this.examTypes.findAssigned(schoolId);
  }
}
