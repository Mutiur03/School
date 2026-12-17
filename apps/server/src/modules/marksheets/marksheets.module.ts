import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { MarksheetCacheService } from './cache/marksheet-cache.service.js';
import { MarksheetHashService } from './cache/marksheet-hash.service.js';
import { MarksheetJobsService } from './jobs/marksheet-jobs.service.js';
import { marksheetQueueCloser, marksheetQueueProvider } from './jobs/marksheet.queue.js';
import { MarksheetWorker } from './jobs/marksheet.worker.js';
import { MarksheetProgressGateway } from './progress/marksheet-progress.gateway.js';
import { MarksheetsController } from './marksheets.controller.js';
import { ClassSummaryService } from './pdf/class-summary.service.js';
import { MarksheetRenderer } from './pdf/marksheet-renderer.js';

/** Marksheet PDFs: renderer, R2 cache (hash + serve/invalidate), RabbitMQ jobs + worker. */
@Module({
  imports: [NotificationsModule],
  controllers: [MarksheetsController],
  providers: [
    marksheetQueueProvider,
    marksheetQueueCloser,
    MarksheetRenderer,
    MarksheetHashService,
    MarksheetCacheService,
    MarksheetJobsService,
    MarksheetWorker,
    MarksheetProgressGateway,
    ClassSummaryService,
  ],
  exports: [MarksheetRenderer, MarksheetCacheService, MarksheetJobsService, ClassSummaryService],
})
export class MarksheetsModule {}
