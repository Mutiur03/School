import { Injectable, Logger } from '@nestjs/common';
import { DEFAULT_WEEKLY_OFF_DAYS, weekdayOf } from '@school/shared-schemas';
import { rlsTransaction } from '@/config/prisma.js';
import { FeeReportService } from '../fees/fee-report/fee-report.service.js';
import { SmsSettingsService } from '../sms-settings/sms-settings.service.js';
import { DashboardAttentionService, schoolToday } from './dashboard-attention.service.js';

@Injectable()
export class DashboardService {
  private readonly log = new Logger(DashboardService.name);

  constructor(
    private readonly attention: DashboardAttentionService,
    private readonly fees: FeeReportService,
  ) {}

  /** Everything the admin home shows. Only the overview is required; a failing part is `null`. */
  async findAll(schoolId: number, days: number, date = schoolToday()) {
    const optional = <T>(part: string, work: Promise<T>) =>
      work.catch((e: Error) => {
        this.log.warn(`Dashboard ${part} failed: ${e.message}`);
        return null;
      });
    // The four database parts share one transaction (RLS setup + BEGIN/COMMIT once, one pooled
    // connection; nested `rlsTransaction` calls reuse it). The SMS balance calls an external API,
    // so it stays outside and runs meanwhile.
    const sms = optional('sms balance', SmsSettingsService.getBalance());
    const [overview, attendance, attention, fees] = await rlsTransaction(() =>
      Promise.all([
        this.getDashboardData(),
        this.getAttendanceData(schoolId, days),
        optional('attention', this.attention.get(schoolId)),
        optional('fees', this.fees.summary(schoolId, date)),
      ]),
    );
    return { overview, attendance, attention, fees, sms: await sms };
  }

  private formatDateKey(date: Date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  /**
   * Daily present / absent / ran-away counts for the last 7, 15 or 30 days. `off` marks a day the
   * school was closed (a holiday, else one of its weekly off days), so the chart can tell it from
   * a school day with no records.
   */
  async getAttendanceData(schoolId: number, attendanceDays = 7) {
    const allowedDays = [7, 15, 30];
    const days = allowedDays.includes(attendanceDays) ? attendanceDays : 7;
    const currentDate = new Date();

    try {
      const timelineDates: string[] = [];
      for (let offset = days - 1; offset >= 0; offset -= 1) {
        const cursor = new Date(currentDate);
        cursor.setDate(currentDate.getDate() - offset);
        timelineDates.push(this.formatDateKey(cursor));
      }

      const startDate = timelineDates[0];
      const endDate = timelineDates[timelineDates.length - 1];
      // One transaction per request: RLS setup + BEGIN/COMMIT run once, not per query.
      const [school, holidays, attendanceGrouped] = await rlsTransaction((tx) =>
        Promise.all([
          tx.school.findUnique({ where: { id: schoolId }, select: { weeklyOffDays: true } }),
          tx.holidays.findMany({
            where: {
              school_id: schoolId,
              start_date: { lte: endDate },
              end_date: { gte: startDate },
            },
            select: { start_date: true, end_date: true },
          }),
          tx.attendence.groupBy({
            by: ['date', 'status'],
            where: {
              school_id: schoolId,
              date: { gte: startDate },
              status: { in: ['present', 'absent', 'run-awayed'] },
            },
            _count: { _all: true },
          }),
        ]),
      );
      const offDays = school?.weeklyOffDays ?? DEFAULT_WEEKLY_OFF_DAYS;
      const offOf = (date: string): 'holiday' | 'weekly' | null => {
        if (
          holidays.some(
            (h) => h.start_date && h.end_date && h.start_date <= date && date <= h.end_date,
          )
        )
          return 'holiday';
        return offDays.includes(weekdayOf(date)) ? 'weekly' : null;
      };
      const countsByDate = new Map<
        string,
        { present: number; absent: number; run_awayed: number }
      >();

      for (const row of attendanceGrouped) {
        if (!timelineDates.includes(row.date)) continue;

        const current = countsByDate.get(row.date) ?? {
          present: 0,
          absent: 0,
          run_awayed: 0,
        };

        if (row.status === 'present') current.present = row._count._all;
        else if (row.status === 'absent') current.absent = row._count._all;
        else if (row.status === 'run-awayed') current.run_awayed = row._count._all;

        countsByDate.set(row.date, current);
      }

      return timelineDates.map((date) => {
        const counts = countsByDate.get(date) ?? {
          present: 0,
          absent: 0,
          run_awayed: 0,
        };

        const [yearPart, monthPart, dayPart] = date.split('-').map(Number);
        const displayDate = new Date(yearPart, monthPart - 1, dayPart)
          .toLocaleDateString('en-US', {
            day: '2-digit',
            month: 'short',
          })
          .replace(',', '');

        return {
          name: displayDate,
          present: counts.present,
          absent: counts.absent,
          run_awayed: counts.run_awayed,
          sort_date: date,
          off: offOf(date),
        };
      });
    } catch (error: any) {
      console.warn('Error fetching attendance data:', error.message);
      return [];
    }
  }

  async getDashboardData() {
    const year = new Date().getFullYear();
    const currentDate = new Date();

    // Helper function to convert MM-DD-YYYY to Date object
    const parseEventDate = (dateStr: string) => {
      const [month, day, year] = dateStr.split('-');
      return new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    };

    // Execute queries with individual error handling
    let studentCount = 0;
    let teacherCount = 0;
    let announcements = [] as any[];
    let events = [] as any[];
    let examSchedule = [] as any[];

    // Independent queries — run in parallel while keeping per-query fallbacks.
    const [studentRes, teacherRes, announcementRes, eventRes, examRes] = await rlsTransaction(
      (tx) =>
        Promise.allSettled([
          tx.student_enrollments.count({
            where: { year: year },
          }),
          tx.teachers.count({
            where: { available: true },
          }),
          // Published only: a scheduled notice is not "latest" until its date.
          tx.notices.findMany({
            where: { created_at: { lte: new Date() } },
            select: {
              id: true,
              title: true,
              created_at: true,
              file: true,
            },
            orderBy: { created_at: 'desc' },
            take: 5,
          }),
          tx.events.findMany({
            select: {
              id: true,
              title: true,
              date: true,
              location: true,
              details: true,
            },
            orderBy: { date: 'asc' },
          }),
          tx.exams.findMany({
            where: {
              exam_year: year,
            },
            select: {
              exam_name: true,
              start_date: true,
              end_date: true,
              exam_year: true,
            },
            orderBy: { start_date: 'asc' },
            take: 5,
          }),
        ]),
    );

    if (studentRes.status === 'fulfilled') studentCount = studentRes.value;
    else console.warn('Error fetching student count:', studentRes.reason?.message);

    if (teacherRes.status === 'fulfilled') teacherCount = teacherRes.value;
    else console.warn('Error fetching teacher count:', teacherRes.reason?.message);

    if (announcementRes.status === 'fulfilled') announcements = announcementRes.value;
    else console.warn('Error fetching announcements:', announcementRes.reason?.message);

    if (eventRes.status === 'fulfilled') events = eventRes.value;
    else console.warn('Error fetching events:', eventRes.reason?.message);

    if (examRes.status === 'fulfilled') examSchedule = examRes.value;
    else console.warn('Error fetching exam schedule:', examRes.reason?.message);

    // Filter events that are upcoming (date >= current date)
    const upcomingEvents = (events || [])
      .filter((event) => {
        try {
          if (!event.date) return false;
          const eventDate = parseEventDate(event.date);
          return eventDate >= currentDate;
        } catch {
          console.error('Error parsing event date:', event.date);
          return false;
        }
      })
      .slice(0, 10);

    // Count upcoming events
    const upcomingEventCount = (events || []).filter((event) => {
      try {
        if (!event.date) return false;
        const eventDate = parseEventDate(event.date);
        return eventDate >= currentDate;
      } catch {
        return false;
      }
    }).length;

    const formattedAnnouncements = (announcements || []).map((announcement) => ({
      id: announcement.id,
      title: announcement.title || 'No title',
      content: 'No details available',
      date: announcement.created_at,
      url: announcement.file,
    }));

    return {
      quickStats: {
        students: studentCount || 0,
        teachers: teacherCount || 0,
        events: upcomingEventCount || 0,
      },
      announcements: formattedAnnouncements,
      events: upcomingEvents || [],
      examSchedule: (examSchedule || []).map((exam) => ({
        name: exam.exam_name || 'Unnamed exam',
        start_date: exam.start_date,
        end_date: exam.end_date,
      })),
    };
  }
}
