import { Module } from '@nestjs/common';
import { StudentImportController } from './student-import.controller.js';
import { StudentImportService } from './student-import.service.js';

@Module({
  controllers: [StudentImportController],
  providers: [StudentImportService],
  exports: [StudentImportService],
})
export class StudentImportModule {}
