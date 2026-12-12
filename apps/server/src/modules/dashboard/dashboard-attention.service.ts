import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@/generated/prisma/client.js';
import { DEFAULT_WEEKLY_OFF_DAYS, WEEKDAY_NAMES, weekdayOf } from '@school/shared-schemas';
import { PRISMA } from '../../common/prisma.module.js';

/** Today's date in the school's time zone, as stored in `attendence.date` (YYYY-MM-DD). */
export const schoolToday = (now = new Date()) =>
  now.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });

export interface DashboardAttention {
  date: string;
  /** Title of a holiday that covers today, or null. */
  holiday: string | null;
  /** Weekday name ("Friday") when today is one of the school's weekly off days, or null. */
  weeklyOff: string | null;
  attendance: {
    /** Class/section pairs with enrolled students this year. */
    classes: number;
    /** Pairs with at least one attendance record today. */
    marked: number;
    /** Pairs with no attendance record today, in class then section order. */
    missing: { level: number; section: string }[];
  };
  /** Gallery photos waiting for review. */
  galleryPending: number;
}

/**
 * What the admin should act on today: classes without attendance and photos to review. Today's
 * holiday and weekly off day come back too, so the app does not ask for attendance on them.
 */
@Injectable()
export class DashboardAttentionService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async get(schoolId: number, now = new Date()): Promise<DashboardAttention> {
    const date = schoolToday(now);
    const year = Number(date.slice(0, 4));

    const [enrollments, holiday, galleryPending, school] = await Promise.all([
      this.prisma.student_enrollments.findMany({
        where: { school_id: schoolId, year, student: { available: true } },
        select: { student_id: true, class: true, section: true },
      }),
      this.prisma.holidays.findFirst({
        where: { school_id: schoolId, start_date: { lte: date }, end_date: { gte: date } },
        select: { title: true },
      }),
      this.prisma.gallery.count({ where: { school_id: schoolId, status: 'pending' } }),
      this.prisma.school.findUnique({
        where: { id: schoolId },
        select: { weeklyOffDays: true },
      }),
    ]);
    const offDays = school?.weeklyOffDays ?? DEFAULT_WEEKLY_OFF_DAYS;
    const weekday = weekdayOf(date);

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

    const groups = new Map<string, { level: number; section: string; marked: boolean }>();
    for (const e of enrollments) {
      const key = `${e.class}-${e.section}`;
      const g = groups.get(key) ?? { level: e.class, section: e.section, marked: false };
      if (markedStudents.has(e.student_id)) g.marked = true;
      groups.set(key, g);
    }
    const all = [...groups.values()].sort(
      (a, b) => a.level - b.level || a.section.localeCompare(b.section),
    );
    const missing = all.filter((g) => !g.marked).map(({ level, section }) => ({ level, section }));

    return {
      date,
      holiday: holiday ? (holiday.title ?? 'Holiday') : null,
      weeklyOff: offDays.includes(weekday) ? WEEKDAY_NAMES[weekday]! : null,
      attendance: { classes: all.length, marked: all.length - missing.length, missing },
      galleryPending,
    };
  }
}
