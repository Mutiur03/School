import { Module } from '@nestjs/common';
import { MarksheetsModule } from '../marksheets/marksheets.module.js';
import { ExamController } from './exam.controller.js';
import { ExamService } from './exam.service.js';

@Module({
  imports: [MarksheetsModule],
  providers: [ExamService],
  controllers: [ExamController],
})
export class ExamModule {}
