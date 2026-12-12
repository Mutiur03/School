import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { DashboardAttentionService } from './dashboard-attention.service.js';
import { DashboardService } from './dashboard.service.js';
import { AttendanceQueryDto } from './dto/attendance-query.dto.js';

/** Admin home screen. */
@Controller('dashboard')
@UseGuards(Auth('admin'))
export class DashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly attentionService: DashboardAttentionService,
  ) {}

  /** Announcements, events, exam schedule and headline counts. */
  @Get('overview')
  overview() {
    return this.dashboard.getDashboardData();
  }

  /** Daily present/absent series for the last `days` days, with each closed day marked. */
  @Get('attendance-summary')
  attendance(@SchoolId() schoolId: number, @Query() query: AttendanceQueryDto) {
    return this.dashboard.getAttendanceData(schoolId, query.days ?? 7);
  }

  /** Classes with no attendance yet today, today's holiday or weekly off day, and photos to review. */
  @Get('attention')
  attention(@SchoolId() schoolId: number) {
    return this.attentionService.get(schoolId);
  }
}
