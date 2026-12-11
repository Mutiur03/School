import { Module } from '@nestjs/common';
import { AttendanceSmsController } from './attendance-sms.controller.js';
import { AttendanceSmsService } from './attendance-sms.service.js';

@Module({
  controllers: [AttendanceSmsController],
  providers: [AttendanceSmsService],
  exports: [AttendanceSmsService],
})
export class AttendanceSmsModule {}
