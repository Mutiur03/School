import { Module } from '@nestjs/common';
import { MarksheetsModule } from '../marksheets/marksheets.module.js';
import { HeadMessageController } from './head-message.controller.js';
import { HeadMessageService } from './head-message.service.js';
import { TeacherController } from './teacher.controller.js';
import { TeacherService } from './teacher.service.js';

@Module({
  imports: [MarksheetsModule],
  controllers: [TeacherController, HeadMessageController],
  providers: [TeacherService, HeadMessageService],
})
export class TeacherModule {}
