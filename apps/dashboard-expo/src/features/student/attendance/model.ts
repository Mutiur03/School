/**
 * Pure helpers behind the student's attendance page and home card. The page reads a whole year at
 * once; months, rates and the days missed are worked out here. No React, so it can be unit tested.
 */
import type { StudentAttendance, StudentAttendanceDay } from '@/lib/api';
import type { Holiday } from '@/lib/api/holidays';
import { WEEKDAY_NAMES, isOffDate, weekdayOf } from '@/features/school/weekly-off-model';

export interface AttendanceSum {
  present: number;
  absent: number;
  ranAway: number;
  /** Days marked. */
  total: number;
  /** Present %, rounded as the server does; null when nothing is marked. */
  rate: number | null;
}

type Day = Pick<StudentAttendanceDay, 'date' | 'status'>;

export function sumDays(days: readonly Day[]): AttendanceSum {
  const count = (s: Day['status']) => days.filter((d) => d.status === s).length;
  const present = count('present');
  const total = days.length;
  return {
    present,
    absent: count('absent'),
    ranAway: count('run-awayed'),
    total,
    rate: total ? Math.round((present / total) * 100) : null,
  };
}

const monthPrefix = (year: number, month: number) =>
  `${year}-${String(month + 1).padStart(2, '0')}-`;

/** Records of one month (0-based). */
export const inMonth = <T extends Pick<Day, 'date'>>(
  days: readonly T[],
  year: number,
  month: number,
): T[] => days.filter((d) => d.date.startsWith(monthPrefix(year, month)));

export type CellKind = 'present' | 'absent' | 'ranAway' | 'unknown' | 'holiday' | 'off' | 'none';

const KIND: Record<StudentAttendanceDay['status'], CellKind> = {
  present: 'present',
  absent: 'absent',
  'run-awayed': 'ranAway',
  unknown: 'unknown',
};

export type HolidayLike = Pick<Holiday, 'id' | 'title' | 'start_date' | 'end_date' | 'is_optional'>;

/** What the calendar shows for a day. A marked day keeps its mark, also on a holiday. */
export function cellKind(
  date: string,
  marked: ReadonlyMap<string, StudentAttendanceDay['status']>,
  holidays: readonly HolidayLike[],
  offDays: readonly number[],
): CellKind {
  const status = marked.get(date);
  if (status) return KIND[status];
  if (holidays.some((h) => !h.is_optional && h.start_date <= date && h.end_date >= date))
    return 'holiday';
  return isOffDate(date, offDays) ? 'off' : 'none';
}

export interface MissedDay {
  date: string;
  /** "Monday 14". */
  label: string;
  ranAway: boolean;
}

/** Absent and ran away days, latest first. */
export const missedDays = (days: readonly Day[]): MissedDay[] =>
  days
    .filter((d) => d.status === 'absent' || d.status === 'run-awayed')
    .map((d) => ({
      date: d.date,
      label: `${WEEKDAY_NAMES[weekdayOf(d.date)] ?? ''} ${Number(d.date.slice(8, 10))}`.trim(),
      ranAway: d.status === 'run-awayed',
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

/** Every month of the year so far with its present %. Later months are left out. */
export function yearMonths(data: Pick<StudentAttendance, 'records'>, year: number, now: Date) {
  const last = year === now.getFullYear() ? now.getMonth() : 11;
  return Array.from({ length: last + 1 }, (_, month) => ({
    month,
    rate: sumDays(inMonth(data.records, year, month)).rate,
  }));
}

export const daysText = (s: AttendanceSum) =>
  `${s.present} of ${s.total} school ${s.total === 1 ? 'day' : 'days'}`;
