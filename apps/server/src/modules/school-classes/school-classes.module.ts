import { Module } from '@nestjs/common';
import { PlatformSchoolClassesController } from './platform-school-classes.controller.js';
import { SchoolClassesController } from './school-classes.controller.js';
import { SchoolClassesService } from './school-classes.service.js';

@Module({
  controllers: [SchoolClassesController, PlatformSchoolClassesController],
  providers: [SchoolClassesService],
  exports: [SchoolClassesService],
})
export class SchoolClassesModule {}
