import { Module } from '@nestjs/common';
import { DashboardService } from './dashboard.service.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardAttentionService } from './dashboard-attention.service.js';

@Module({
  providers: [DashboardService, DashboardAttentionService],
  controllers: [DashboardController],
})
export class DashboardModule {}
