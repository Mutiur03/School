import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { DashboardService } from './dashboard.service.js';
import { DashboardQueryDto } from './dto/dashboard-query.dto.js';

/** Admin home screen: everything it shows, in one response. */
@Controller('dashboard')
@UseGuards(Auth('admin'))
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /**
   * `overview` (announcements, events, exam schedule, headline counts), `attendance` (daily series
   * for `days`), `attention` (classes without attendance today, holiday/weekly off, photos to
   * review), `fees` (collection summary for `date`) and `sms` (balance).
   * Only `overview` is required: a part that fails comes back `null` and the rest still render.
   */
  @Get()
  findAll(@SchoolId() schoolId: number, @Query() q: DashboardQueryDto) {
    return this.dashboard.findAll(schoolId, q.days ?? 7, q.date);
  }
}
