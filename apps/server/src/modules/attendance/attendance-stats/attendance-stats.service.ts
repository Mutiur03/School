import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../../common/prisma.module.js';

/** Day summary of one class: attendance counts per status and how its SMS went. */
@Injectable()
export class AttendanceStatsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async findOne(
    schoolId: number,
    { date, level, section, year }: { date: string; level: number; section: string; year: number },
  ) {
    const enrollments = await this.prisma.student_enrollments.findMany({
      where: {
        school_id: schoolId,
        class: level,
        section,
        year,
        student: { available: true },
      },
      select: { student_id: true },
    });
    const studentIds = enrollments.map((e) => e.student_id);

    const [attendance, sms] = await Promise.all([
      this.prisma.attendence.groupBy({
        by: ['status'],
        where: { school_id: schoolId, date, student_id: { in: studentIds } },
        _count: { status: true },
      }),
      this.prisma.sms_logs.groupBy({
        by: ['status'],
        where: {
          school_id: schoolId,
          category: 'attendance',
          attendance_date: date,
          student_id: { in: studentIds },
        },
        _count: { status: true },
      }),
    ]);

    const attendanceCount = (status: string) =>
      attendance.find((a) => a.status === status)?._count.status ?? 0;
    const smsCount = (status: string) => sms.find((s) => s.status === status)?._count.status ?? 0;

    return {
      present: attendanceCount('present'),
      absent: attendanceCount('absent'),
      runAwayed: attendanceCount('run-awayed'),
      sms: {
        successful: smsCount('sent'),
        failed: smsCount('failed'),
        pending: smsCount('pending'),
      },
    };
  }
}
