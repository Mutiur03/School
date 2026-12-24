import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { ActivityService } from './activity.service.js';
import { ActivityQueryDto } from './dto/activity-query.dto.js';

/** The school's own activity record, for its admins. Read-only: no route changes an entry. */
@Controller('activity')
@UseGuards(Auth('admin'))
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get()
  findAll(@SchoolId() schoolId: number, @Query() q: ActivityQueryDto) {
    return this.activity.findAll(schoolId, q);
  }

  @Get('people')
  people(@SchoolId() schoolId: number) {
    return this.activity.people(schoolId);
  }

  @Get(':id')
  findOne(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.activity.findOne(schoolId, id);
  }
}
