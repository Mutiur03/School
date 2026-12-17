import { Module } from '@nestjs/common';
import { FeeReportModule } from '../fees/fee-report/fee-report.module.js';
import { DashboardService } from './dashboard.service.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardAttentionService } from './dashboard-attention.service.js';

@Module({
  imports: [FeeReportModule],
  providers: [DashboardService, DashboardAttentionService],
  controllers: [DashboardController],
})
export class DashboardModule {}
