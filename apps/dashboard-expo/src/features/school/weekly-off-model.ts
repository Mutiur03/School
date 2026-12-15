/**
 * The school's weekly off days (0 = Sunday … 6 = Saturday), shared by the Holidays page, the
 * admin home, attendance and the student calendar. Read from GET /api/school and edited with
 * PATCH /api/school on the Holidays page. Pure helpers here; the hook is in weekly-off.ts.
 */
// Same values as DEFAULT_WEEKLY_OFF_DAYS / WEEKDAY_NAMES / weekdayOf in @school/shared-schemas,
// kept here because that package is ESM-only and this file must stay importable by node tests.

/** Friday and Saturday: the default for every school. */
export const DEFAULT_WEEKLY_OFF_DAYS: readonly number[] = [5, 6];

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** Weekday (0 = Sunday … 6 = Saturday) of a YYYY-MM-DD calendar date, or -1 if invalid. */
export function weekdayOf(ymd: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return -1;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? -1 : d.getUTCDay();
}

/** Query key parts under the private prefix; invalidate this after saving. */
export const WEEKLY_OFF_KEY = ['weekly-off-days'] as const;

/** The week as the school counts it: Saturday first (Bangladesh), Friday last. */
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5] as const;

export const WEEKDAY_SHORT = WEEKDAY_NAMES.map((n) => n.slice(0, 3));

/**
 * "Friday", "Friday and Saturday", "Thursday, Friday and Saturday". Calendar order (Sunday first)
 * by default; the school-days line passes WEEK_ORDER so it reads "Saturday … Thursday".
 */
export function joinDays(
  days: readonly number[],
  order: readonly number[] = [0, 1, 2, 3, 4, 5, 6],
): string {
  const names = order.filter((d) => days.includes(d)).map((d) => WEEKDAY_NAMES[d]!);
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Headline for the off days, e.g. "Friday and Saturday" or "No weekly off day". */
export function offDaysText(days: readonly number[]): string {
  return days.length ? joinDays(days) : 'No weekly off day';
}

/** "Classes run Sunday to Thursday." from the off days, as the setting's summary line. */
export function classesRunText(days: readonly number[]): string {
  const school = WEEK_ORDER.filter((d) => !days.includes(d));
  if (!school.length) return 'Keep at least one school day.';
  if (!days.length) return 'Classes run every day of the week.';
  const idx = school.map((d) => WEEK_ORDER.indexOf(d));
  const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1]! + 1);
  if (contiguous && school.length > 1)
    return `Classes run ${WEEKDAY_NAMES[school[0]!]} to ${WEEKDAY_NAMES[school.at(-1)!]}.`;
  return `Classes run on ${joinDays(school, WEEK_ORDER)}.`;
}

/** True when the YYYY-MM-DD date falls on one of the off days. */
export function isOffDate(ymd: string, days: readonly number[]): boolean {
  const wd = weekdayOf(ymd);
  return wd >= 0 && days.includes(wd);
}

/** The first school day after `ymd` (skipping off days), as a weekday name, or null. */
export function nextSchoolDay(ymd: string, days: readonly number[]): string | null {
  const wd = weekdayOf(ymd);
  if (wd < 0 || days.length >= 7) return null;
  for (let i = 1; i <= 7; i++) {
    const next = (wd + i) % 7;
    if (!days.includes(next)) return WEEKDAY_NAMES[next]!;
  }
  return null;
}

/** Adds or removes `day`, keeping the list sorted. */
export function toggleDay(days: readonly number[], day: number): number[] {
  return days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b);
}

/** True when both lists hold the same days, in any order. */
export function sameDays(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((d) => b.includes(d));
}
