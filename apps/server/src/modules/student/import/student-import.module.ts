import { Module } from '@nestjs/common';
import { SchoolClassesModule } from '../../school-classes/school-classes.module.js';
import { StudentImportController } from './student-import.controller.js';
import { StudentImportService } from './student-import.service.js';

@Module({
  imports: [SchoolClassesModule],
  controllers: [StudentImportController],
  providers: [StudentImportService],
  exports: [StudentImportService],
})
export class StudentImportModule {}
