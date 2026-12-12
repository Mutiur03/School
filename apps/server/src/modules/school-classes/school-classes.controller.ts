import { Controller, Get } from '@nestjs/common';
import { SchoolId } from '../../common/school-id.decorator.js';
import { SchoolClassesService } from './school-classes.service.js';

/** The school's classes and sections, read-only. Super admins edit them under /platform/schools/:id/classes. */
@Controller('school-classes')
export class SchoolClassesController {
  constructor(private readonly classes: SchoolClassesService) {}

  @Get()
  findAll(@SchoolId() schoolId: number) {
    return this.classes.findAll(schoolId);
  }
}
