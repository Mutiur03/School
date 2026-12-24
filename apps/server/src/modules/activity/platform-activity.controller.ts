import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { Auth } from '../../common/auth.guard.js';
import { PreTenant } from '../../common/tenant-context.decorators.js';
import { ActivityService } from './activity.service.js';
import { PlatformActivityQueryDto } from './dto/activity-query.dto.js';

/** Super admin: the activity of every school and of the platform team. */
@Controller('platform/activity')
@PreTenant()
@UseGuards(Auth('super_admin'))
export class PlatformActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get()
  findAll(@Query() q: PlatformActivityQueryDto) {
    return this.activity.findAllPlatform(q);
  }

  @Get('people')
  people(@Query() q: PlatformActivityQueryDto) {
    return this.activity.peoplePlatform(q.school);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.activity.findOnePlatform(id);
  }
}
