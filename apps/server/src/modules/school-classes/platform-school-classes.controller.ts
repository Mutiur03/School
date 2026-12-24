import { Body, Controller, Get, Param, ParseIntPipe, Put, UseGuards } from '@nestjs/common';
import { schoolClassesSchema, type SchoolClassesData } from '@school/shared-schemas';
import { Activity } from '../../common/activity/activity.decorator.js';
import { inPath } from '../../common/activity/targets.js';
import { Auth } from '../../common/auth.guard.js';
import { PreTenant } from '../../common/tenant-context.decorators.js';
import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import { SchoolClassesService } from './school-classes.service.js';

/** Super-admin management of a school's classes and sections. Pre-tenant: the school is the path id. */
@Controller('platform/schools/:id/classes')
@PreTenant()
@UseGuards(Auth('super_admin'))
export class PlatformSchoolClassesController {
  constructor(private readonly classes: SchoolClassesService) {}

  /** The list with this year's student count per section (`students`). */
  @Get()
  findAll(@Param('id', ParseIntPipe) id: number) {
    return this.classes.findAllWithStudents(id);
  }

  /** Replaces the whole list (classes and their sections). */
  @Put()
  @Activity('classes', 'changed', 'Changed the classes and sections', { school: inPath })
  replace(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodBodyPipe(schoolClassesSchema)) body: SchoolClassesData,
  ) {
    return this.classes.replace(id, body);
  }
}
