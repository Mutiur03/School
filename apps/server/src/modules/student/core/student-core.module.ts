import { Module } from '@nestjs/common';
import { SchoolClassesModule } from '../../school-classes/school-classes.module.js';
import { EnrollmentController } from './enrollment.controller.js';
import { EnrollmentService } from './enrollment.service.js';
import { StudentPhotoService } from './student-photo.service.js';
import { StudentController } from './student.controller.js';
import { StudentService } from './student.service.js';

@Module({
  imports: [SchoolClassesModule],
  controllers: [StudentController, EnrollmentController],
  providers: [StudentService, StudentPhotoService, EnrollmentService],
  exports: [StudentService, StudentPhotoService, EnrollmentService],
})
export class StudentCoreModule {}
