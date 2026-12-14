import { Module } from '@nestjs/common';
import { CoreModule } from './common/core.module.js';
import { PrismaModule } from './common/prisma.module.js';
import { AttendanceSheetModule } from './modules/attendance/attendance-sheet/attendance-sheet.module.js';
import { MarksheetsModule } from './modules/marksheets/marksheets.module.js';

/** The queue consumers' graph only. Every other feature module stays out of the worker process. */
@Module({
  imports: [PrismaModule, CoreModule, MarksheetsModule, AttendanceSheetModule],
})
export class WorkerModule {}
