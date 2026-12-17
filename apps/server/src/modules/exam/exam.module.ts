import { Module } from '@nestjs/common';
import { ExamResultFilesModule } from '../exam-result-files/exam-result-files.module.js';
import { MarksheetsModule } from '../marksheets/marksheets.module.js';
import { ExamController } from './exam.controller.js';
import { ExamOverviewService } from './exam-overview.service.js';
import { ExamService } from './exam.service.js';

@Module({
  imports: [MarksheetsModule, ExamResultFilesModule],
  providers: [ExamService, ExamOverviewService],
  controllers: [ExamController],
})
export class ExamModule {}
