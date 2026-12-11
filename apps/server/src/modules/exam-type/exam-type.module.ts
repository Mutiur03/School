import { Module } from '@nestjs/common';
import { ExamTypeController } from './exam-type.controller.js';
import { ExamTypeService } from './exam-type.service.js';
import { PlatformExamTypesController } from './platform-exam-types.controller.js';

@Module({
  controllers: [ExamTypeController, PlatformExamTypesController],
  providers: [ExamTypeService],
})
export class ExamTypeModule {}
