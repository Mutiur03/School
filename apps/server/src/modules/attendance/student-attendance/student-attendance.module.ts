import { Module } from '@nestjs/common';
import { AttendanceSheetModule } from '../attendance-sheet/attendance-sheet.module.js';
import { AttendanceSmsModule } from '../attendance-sms/attendance-sms.module.js';
import { StudentAttendanceController } from './student-attendance.controller.js';
import { StudentAttendanceService } from './student-attendance.service.js';

@Module({
  imports: [AttendanceSheetModule, AttendanceSmsModule],
  controllers: [StudentAttendanceController],
  providers: [StudentAttendanceService],
})
export class StudentAttendanceModule {}
