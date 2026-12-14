import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { PRISMA } from '../../../common/prisma.module.js';

/** Today's date in the school's time zone, as stored in `attendence.date` (YYYY-MM-DD). */
export const attendanceToday = (now = new Date()) =>
  now.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });

export interface AttendanceTodayClass {
  level: number;
  /** '' for a class without sections. */
  section: string;
  /** At least one student of this class/section has a mark today. */
  done: boolean;
}

export interface AttendanceToday {
  date: string;
  /** Every class/section with enrolled students this year, in class then section order. */
  classes: AttendanceTodayClass[];
}

/** Which classes and sections already have attendance saved today, for the class picker. */
@Injectable()
export class AttendanceTodayService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async get(schoolId: number, now = new Date()): Promise<AttendanceToday> {
    const date = attendanceToday(now);
    const year = Number(date.slice(0, 4));

    const enrollments = await this.prisma.student_enrollments.findMany({
      where: { school_id: schoolId, year, student: { available: true } },
      select: { student_id: true, class: true, section: true },
    });
    const marked = enrollments.length
      ? await this.prisma.attendence.findMany({
          where: {
            school_id: schoolId,
            date,
            student_id: { in: enrollments.map((e) => e.student_id) },
          },
          select: { student_id: true },
          distinct: ['student_id'],
        })
      : [];
    const markedStudents = new Set(marked.map((m) => m.student_id));

    const groups = new Map<string, AttendanceTodayClass>();
    for (const e of enrollments) {
      const section = (e.section ?? '').trim();
      const key = `${e.class}|${section}`;
      const g = groups.get(key) ?? { level: e.class, section, done: false };
      if (markedStudents.has(e.student_id)) g.done = true;
      groups.set(key, g);
    }
    const classes = [...groups.values()].sort(
      (a, b) => a.level - b.level || a.section.localeCompare(b.section),
    );
    return { date, classes };
  }
}
