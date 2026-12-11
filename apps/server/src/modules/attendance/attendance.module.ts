import { Module } from '@nestjs/common';
import { AttendanceSheetModule } from './attendance-sheet/attendance-sheet.module.js';
import { AttendanceSmsModule } from './attendance-sms/attendance-sms.module.js';
import { AttendanceStatsModule } from './attendance-stats/attendance-stats.module.js';
import { StudentAttendanceModule } from './student-attendance/student-attendance.module.js';

@Module({
  imports: [
    StudentAttendanceModule,
    AttendanceStatsModule,
    AttendanceSmsModule,
    AttendanceSheetModule,
  ],
})
export class AttendanceModule {}
