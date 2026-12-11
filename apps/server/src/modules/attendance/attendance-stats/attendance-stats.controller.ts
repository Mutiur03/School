import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Auth } from '../../../common/auth.guard.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { AttendanceStatsService } from './attendance-stats.service.js';
import { AttendanceStatsQueryDto } from './dto/attendance-stats-query.dto.js';

@Controller('attendance/stats')
@UseGuards(Auth('admin', 'teacher'))
export class AttendanceStatsController {
  constructor(private readonly stats: AttendanceStatsService) {}

  @Get()
  findOne(@SchoolId() schoolId: number, @Query() q: AttendanceStatsQueryDto) {
    return this.stats.findOne(schoolId, { ...q, section: q.section.trim() });
  }
}
