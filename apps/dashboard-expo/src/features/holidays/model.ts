/** Pure helpers behind the Holidays page (dashboard/src/pages/Admin/Holidays.tsx). */
import type { Holiday, HolidayInput } from '@/lib/api';

const DAY_MS = 86_400_000;
const isoDay = /^\d{4}-\d{2}-\d{2}$/;

/** Midnight UTC of a `YYYY-MM-DD` day (NaN when malformed). */
export const dayValue = (ymd: string) => (isoDay.test(ymd) ? Date.parse(`${ymd}T00:00:00Z`) : NaN);

export const todayYmd = (now = new Date()) => {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/** Inclusive length in days (1 for a single day). */
export function dayCount(h: Pick<Holiday, 'start_date' | 'end_date'>): number {
  const a = dayValue(h.start_date);
  const b = dayValue(h.end_date);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 1;
  return Math.round((b - a) / DAY_MS) + 1;
}

/** Holidays that touch `year`. */
export const inYear = (list: readonly Holiday[], year: number) =>
  list.filter(
    (h) => Number(h.start_date.slice(0, 4)) <= year && Number(h.end_date.slice(0, 4)) >= year,
  );

/** Stats strip: count, distinct days off within the year, upcoming, optional. */
export function holidayStats(list: readonly Holiday[], year: number, today: string) {
  const days = new Set<string>();
  const lo = dayValue(`${year}-01-01`);
  const hi = dayValue(`${year}-12-31`);
  for (const h of list) {
    const a = dayValue(h.start_date);
    const b = dayValue(h.end_date);
    if (Number.isNaN(a) || Number.isNaN(b)) continue;
    for (let t = Math.max(a, lo); t <= Math.min(b, hi); t += DAY_MS) {
      days.add(new Date(t).toISOString().slice(0, 10));
    }
  }
  return {
    holidays: list.length,
    daysOff: days.size,
    // Still ahead or running today (web counts by end date).
    upcoming: list.filter((h) => (h.end_date || h.start_date) >= today).length,
    optional: list.filter((h) => h.is_optional).length,
  };
}

/** Year choices: the holidays' start and end years plus this year and next, newest first. */
export function yearOptions(list: readonly Holiday[], current: number): number[] {
  const ys = new Set<number>([current, current + 1]);
  for (const h of list) {
    for (const d of [h.start_date, h.end_date]) {
      const y = Number(d.slice(0, 4));
      if (y > 1900) ys.add(y);
    }
  }
  return [...ys].sort((a, b) => b - a);
}

export type HolidayType = 'mandatory' | 'optional';

/** Search title/description and filter by type (empty = both). */
export function filterHolidays(
  list: readonly Holiday[],
  q: string,
  types: readonly HolidayType[],
): Holiday[] {
  const needle = q.trim().toLowerCase();
  return list.filter(
    (h) =>
      (!needle ||
        h.title.toLowerCase().includes(needle) ||
        (h.description ?? '').toLowerCase().includes(needle)) &&
      (!types.length || types.includes(h.is_optional ? 'optional' : 'mandatory')),
  );
}

export function validateHoliday(i: HolidayInput): Partial<Record<keyof HolidayInput, string>> {
  const e: Partial<Record<keyof HolidayInput, string>> = {};
  if (!i.title.trim()) e.title = 'Title is required';
  if (Number.isNaN(dayValue(i.start_date))) e.start_date = 'Enter a start date (YYYY-MM-DD)';
  if (Number.isNaN(dayValue(i.end_date))) e.end_date = 'Enter an end date (YYYY-MM-DD)';
  if (!e.start_date && !e.end_date && i.end_date < i.start_date) {
    e.end_date = 'End date cannot be before the start date';
  }
  return e;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "15 Apr 2026" (en-GB short), timezone-safe. */
export function formatDay(ymd: string): string {
  if (!isoDay.test(ymd)) return ymd || '—';
  const [y, m, d] = ymd.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

export const formatRange = (h: Pick<Holiday, 'start_date' | 'end_date'>) =>
  dayCount(h) > 1
    ? `${formatDay(h.start_date)} – ${formatDay(h.end_date)}`
    : formatDay(h.start_date);

/** Holidays covering one `YYYY-MM-DD` day (the web calendar's date popup). */
export const holidaysOn = (list: readonly Holiday[], ymd: string) =>
  list.filter((h) => h.start_date <= ymd && (h.end_date || h.start_date) >= ymd);

/** Days of `month` (0-based) in `year` that fall inside any holiday, as `YYYY-MM-DD`. */
export function holidayDaysInMonth(list: readonly Holiday[], year: number, month: number) {
  const days = new Set<string>();
  const last = new Date(year, month + 1, 0).getDate();
  const pre = `${year}-${String(month + 1).padStart(2, '0')}-`;
  for (let d = 1; d <= last; d++) {
    const ymd = `${pre}${String(d).padStart(2, '0')}`;
    if (holidaysOn(list, ymd).length) days.add(ymd);
  }
  return days;
}

/** Holidays that touch `month` (0-based) of `year`, earliest first: the "This month" list. */
export function holidaysInMonth(list: readonly Holiday[], year: number, month: number) {
  const pre = `${year}-${String(month + 1).padStart(2, '0')}`;
  const first = `${pre}-01`;
  const last = `${pre}-${String(new Date(year, month + 1, 0).getDate()).padStart(2, '0')}`;
  return list
    .filter((h) => h.start_date <= last && h.end_date >= first)
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.title.localeCompare(b.title));
}

/**
 * School days in `month` (0-based) of `year`: every date that is neither a weekly off day
 * (0 = Sunday … 6 = Saturday) nor inside a holiday.
 */
export function schoolDaysInMonth(
  list: readonly Holiday[],
  year: number,
  month: number,
  offDays: readonly number[],
): number {
  const holidays = holidayDaysInMonth(list, year, month);
  const last = new Date(year, month + 1, 0).getDate();
  const pre = `${year}-${String(month + 1).padStart(2, '0')}-`;
  let count = 0;
  for (let d = 1; d <= last; d++) {
    const ymd = `${pre}${String(d).padStart(2, '0')}`;
    if (!holidays.has(ymd) && !offDays.includes(new Date(year, month, d).getDay())) count++;
  }
  return count;
}

// ---- Redesign (holidays and events mockup) ----

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ymdOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const weekday = (ymd: string) => new Date(dayValue(ymd)).getUTCDay();

/** "Tue 17 Mar" (no year). */
export function shortDay(ymd: string): string {
  if (!isoDay.test(ymd)) return ymd || '—';
  return `${WD[weekday(ymd)]} ${Number(ymd.slice(8, 10))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]}`;
}

/** "Tue 17 Mar – Wed 25 Mar", or one day. */
export const shortRange = (h: Pick<Holiday, 'start_date' | 'end_date'>) =>
  dayCount(h) > 1 ? `${shortDay(h.start_date)} – ${shortDay(h.end_date)}` : shortDay(h.start_date);

/** Days of a date range that are not weekly off days (0 = Sunday … 6 = Saturday). */
export function schoolDaysOff(
  h: Pick<Holiday, 'start_date' | 'end_date'>,
  offDays: readonly number[],
): number {
  const a = dayValue(h.start_date);
  const b = dayValue(h.end_date || h.start_date);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 0;
  let n = 0;
  for (let t = a; t <= b; t += DAY_MS) if (!offDays.includes(new Date(t).getUTCDay())) n++;
  return n;
}

/** "9 days · 6 school days off", "1 school day off", "Weekly off day already". */
export function offLine(
  h: Pick<Holiday, 'start_date' | 'end_date'>,
  offDays: readonly number[],
): string {
  const n = dayCount(h);
  const s = schoolDaysOff(h, offDays);
  if (n === 1) return s === 0 ? 'Weekly off day already' : '1 school day off';
  return `${n} days · ${s} school ${s === 1 ? 'day' : 'days'} off`;
}

/** Distinct school days (not weekly off days) inside the year's holidays. */
export function yearSchoolDaysOff(
  list: readonly Holiday[],
  year: number,
  offDays: readonly number[],
): number {
  const days = new Set<string>();
  const lo = dayValue(`${year}-01-01`);
  const hi = dayValue(`${year}-12-31`);
  for (const h of list) {
    const a = dayValue(h.start_date);
    const b = dayValue(h.end_date || h.start_date);
    if (Number.isNaN(a) || Number.isNaN(b)) continue;
    for (let t = Math.max(a, lo); t <= Math.min(b, hi); t += DAY_MS) {
      if (!offDays.includes(new Date(t).getUTCDay())) days.add(ymdOf(t));
    }
  }
  return days.size;
}

/** How many weekly off days the year has (104 Fridays and Saturdays in 2026). */
export function offDaysInYear(year: number, offDays: readonly number[]): number {
  let n = 0;
  for (let t = dayValue(`${year}-01-01`); t <= dayValue(`${year}-12-31`); t += DAY_MS) {
    if (offDays.includes(new Date(t).getUTCDay())) n++;
  }
  return n;
}

/** "Fridays and Saturdays". */
export function offDaysPlural(offDays: readonly number[]): string {
  const names = [...offDays].sort().map((d) => `${DAY_NAMES[d]}s`);
  return names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** "Fri/Sat". */
export const offDaysShort = (offDays: readonly number[]) =>
  [...offDays]
    .sort()
    .map((d) => WD[d])
    .join('/');

/** Whole days from today to `ymd` (negative when past). */
export const daysUntil = (ymd: string, today: string) =>
  Math.round((dayValue(ymd) - dayValue(today)) / DAY_MS);

/** "Friday" for a date. */
export const dayName = (ymd: string) => (isoDay.test(ymd) ? DAY_NAMES[weekday(ymd)]! : '');

export const isOffDay = (ymd: string, offDays: readonly number[]) =>
  isoDay.test(ymd) && offDays.includes(weekday(ymd));

/** Holidays grouped by the month they start in, in list order. */
export function byMonth<T extends { start_date?: string; date?: string }>(
  list: readonly T[],
): { key: string; month: number; year: number; items: T[] }[] {
  const out: { key: string; month: number; year: number; items: T[] }[] = [];
  for (const h of list) {
    const d = h.start_date ?? h.date ?? '';
    const key = d.slice(0, 7);
    let g = out.at(-1);
    if (!g || g.key !== key) {
      g = { key, year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) - 1, items: [] };
      out.push(g);
    }
    g.items.push(h);
  }
  return out;
}

/** The same holiday a year on: same day and month (29 Feb becomes 28 Feb). */
export function nextYearDates(h: Pick<Holiday, 'start_date' | 'end_date'>) {
  const shift = (ymd: string) => {
    const y = Number(ymd.slice(0, 4)) + 1;
    let md = ymd.slice(5);
    if (md === '02-29') md = '02-28';
    return `${y}-${md}`;
  };
  return { start_date: shift(h.start_date), end_date: shift(h.end_date || h.start_date) };
}

/** The holiday that is on today, or else the next one. */
export function nowOrNext(list: readonly Holiday[], today: string) {
  const sorted = [...list].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const now = sorted.find((h) => h.start_date <= today && (h.end_date || h.start_date) >= today);
  if (now) return { holiday: now, now: true };
  const next = sorted.find((h) => h.start_date > today);
  return next ? { holiday: next, now: false } : null;
}
