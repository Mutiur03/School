/** Pure helpers behind the student home. No React here, so they can be unit tested. */
import { comparePublishedExams, type StudentAttendanceDay } from '@/lib/api/student-portal';
import type { Exam } from '@/lib/api/exams';
import type { SchoolEvent } from '@/lib/api/events';
import type { AttendanceSum, HolidayLike } from '../attendance/model';
import type { ResultSummary } from '../results/summary';
import { isOffDate, WEEKDAY_NAMES, weekdayOf } from '@/features/school/weekly-off-model';
import { offToday, type HomeNotice } from '@/features/teacher/home/model';

export interface LatestResult {
  exam: string;
  year: number;
  /** `YYYY-MM-DD` or ''. */
  date: string;
  summary: ResultSummary;
}

/** Everything the home shows, also kept on the device for a quick or offline start. */
export interface StudentHome {
  /** YYYY-MM-DD the page is for. */
  date: string;
  me: {
    name: string;
    login_id: string;
    image: string | null;
    class: number;
    section: string;
    roll: number;
    group: string | null;
  };
  /** This month's figures and today's mark; null when they couldn't be read. */
  attendance: { month: AttendanceSum; today: StudentAttendanceDay['status'] | null } | null;
  /** null: nothing published yet. 'failed': couldn't be read. */
  latest: LatestResult | null | 'failed';
  holidays: HolidayLike[];
  exams: Pick<
    Exam,
    'id' | 'exam_name' | 'levels' | 'start_date' | 'end_date' | 'result_date' | 'visible'
  >[];
  events: Pick<SchoolEvent, 'id' | 'title' | 'date' | 'location'>[];
  /** null when they couldn't be read. */
  notices: HomeNotice[] | null;
}

/**
 * Published exams the student sat, newest first: only sessions they were enrolled in (up to this
 * year), and only exams of the class they were in then.
 */
export function publishedFor(
  exams: readonly Exam[],
  enrollments: readonly { year: number; class: number }[],
  thisYear: number,
): Exam[] {
  return [...enrollments]
    .filter((e) => e.year <= thisYear)
    .sort((a, b) => b.year - a.year)
    .flatMap((en) =>
      exams
        .filter((e) => e.visible && e.exam_year === en.year && e.levels.includes(en.class))
        .sort((a, b) => comparePublishedExams(b, a)),
    );
}

const TODAY: Record<StudentAttendanceDay['status'], string> = {
  present: 'You’re marked present today.',
  absent: 'You’re marked absent today.',
  'run-awayed': 'You’re marked as ran away today.',
  unknown: 'Attendance is in for today.',
};

/** The line under the greeting. */
export function homeLine(attendance: StudentHome['attendance'], off: boolean): string {
  if (attendance?.today) return TODAY[attendance.today];
  if (off) return 'No school today.';
  return attendance ? 'Attendance isn’t marked yet today.' : 'Welcome back.';
}

/** The card for a day without school: its name, and when classes are back. */
export function offCard(
  today: string,
  offDays: readonly number[],
  holidays: readonly HolidayLike[],
): { title: string; text: string } | null {
  const off = offToday(today, offDays, holidays);
  if (!off) return null;
  const holiday = holidays.find(
    (h) => !h.is_optional && h.start_date <= today && h.end_date >= today,
  );
  const title =
    holiday?.title ??
    (isOffDate(today, offDays)
      ? `${WEEKDAY_NAMES[weekdayOf(today)]} is a weekly off day`
      : 'No school today');
  return { title, text: off.text.slice(title.length + 2).trim() || 'Enjoy the day off.' };
}
