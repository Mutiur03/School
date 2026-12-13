import { Module } from '@nestjs/common';
import { AttendanceSheetController } from './attendance-sheet.controller.js';
import { AttendanceSheetHashService } from './attendance-sheet-hash.service.js';
import { AttendanceSheetJobsService } from './attendance-sheet-jobs.service.js';
import {
  attendanceSheetQueueCloser,
  attendanceSheetQueueProvider,
} from './attendance-sheet.queue.js';
import { AttendanceSheetRenderer } from './attendance-sheet.renderer.js';
import { AttendanceSheetService } from './attendance-sheet.service.js';
import { AttendanceSheetWorker } from './attendance-sheet.worker.js';

/** Monthly attendance sheet PDF: renderer, R2 cache (hash + serve/invalidate), RabbitMQ jobs + worker. */
@Module({
  controllers: [AttendanceSheetController],
  providers: [
    attendanceSheetQueueProvider,
    attendanceSheetQueueCloser,
    AttendanceSheetRenderer,
    AttendanceSheetHashService,
    AttendanceSheetJobsService,
    AttendanceSheetService,
    AttendanceSheetWorker,
  ],
  exports: [AttendanceSheetService, AttendanceSheetRenderer],
})
export class AttendanceSheetModule {}
