import { Module } from '@nestjs/common';
import { SchoolClassesModule } from '../school-classes/school-classes.module.js';
import { MarksheetsModule } from '../marksheets/marksheets.module.js';
import { LevelController } from './level.controller.js';
import { LevelService } from './level.service.js';

@Module({
  imports: [MarksheetsModule, SchoolClassesModule],
  controllers: [LevelController],
  providers: [LevelService],
})
export class LevelModule {}
