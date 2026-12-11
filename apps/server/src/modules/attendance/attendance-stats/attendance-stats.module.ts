import { Module } from '@nestjs/common';
import { AttendanceStatsController } from './attendance-stats.controller.js';
import { AttendanceStatsService } from './attendance-stats.service.js';

@Module({ controllers: [AttendanceStatsController], providers: [AttendanceStatsService] })
export class AttendanceStatsModule {}
