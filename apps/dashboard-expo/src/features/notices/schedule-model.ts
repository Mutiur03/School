/**
 * Pure helpers for the notice scheduler (SchedulePicker): the month grid, month stepping and the
 * hour / minute / AM-PM clock. Days are `YYYY-MM-DD`, times `HH:MM` (24 hour), both in Bangladesh
 * time (UTC+6, no daylight saving), whatever the device's own time zone is.
 */
const pad = (n: number) => String(n).padStart(2, '0');

const DHAKA_MS = 6 * 3_600_000;

/** Calendar and clock fields of a moment in Bangladesh time. */
export function dhaka(ms: number) {
  const d = new Date(ms + DHAKA_MS);
  return {
    y: d.getUTCFullYear(),
    m0: d.getUTCMonth(),
    d: d.getUTCDate(),
    wd: d.getUTCDay(),
    h: d.getUTCHours(),
    min: d.getUTCMinutes(),
  };
}

/** The day (`YYYY-MM-DD`) a moment falls on in Bangladesh. */
export const dhakaYmd = (ms = Date.now()) => {
  const t = dhaka(ms);
  return `${t.y}-${pad(t.m0 + 1)}-${pad(t.d)}`;
};

/** The time of day (`HH:MM`) of a moment in Bangladesh. */
export const dhakaHm = (ms: number) => {
  const t = dhaka(ms);
  return `${pad(t.h)}:${pad(t.min)}`;
};

/** The moment a Bangladesh day and time is (NaN when either is not valid). */
export const dhakaInstant = (ymd: string, hhmm: string) => Date.parse(`${ymd}T${hhmm}:00+06:00`);

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export interface Month {
  year: number;
  /** 0-11 */
  month: number;
}

export interface Day {
  ymd: string;
  day: number;
  inMonth: boolean;
}

export const ymdOf = (y: number, m0: number, d: number) => `${y}-${pad(m0 + 1)}-${pad(d)}`;

export const monthOf = (ymd: string, fallback = Date.now()): Month => {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(ymd);
  return m
    ? { year: Number(m[1]), month: Number(m[2]) - 1 }
    : { year: dhaka(fallback).y, month: dhaka(fallback).m0 };
};

export function shiftMonth(m: Month, delta: number): Month {
  const i = m.year * 12 + m.month + delta;
  return { year: Math.floor(i / 12), month: ((i % 12) + 12) % 12 };
}

/** Weeks (Sunday first) covering the month; days of the neighbouring months are `inMonth: false`. */
export function monthGrid({ year, month }: Month): Day[][] {
  const first = new Date(year, month, 1).getDay();
  const weeks = Math.ceil((first + new Date(year, month + 1, 0).getDate()) / 7);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = new Date(year, month, 1 - first + w * 7 + d);
      return {
        ymd: ymdOf(date.getFullYear(), date.getMonth(), date.getDate()),
        day: date.getDate(),
        inMonth: date.getMonth() === month,
      };
    }),
  );
}

export interface Clock {
  /** 1-12 */
  hour: number;
  minute: number;
  pm: boolean;
}

export function toClock(hhmm: string): Clock {
  const [h = 8, m = 0] = hhmm.split(':').map(Number);
  return { hour: h % 12 || 12, minute: m, pm: h >= 12 };
}

export const fromClock = ({ hour, minute, pm }: Clock) =>
  `${pad((hour % 12) + (pm ? 12 : 0))}:${pad(minute)}`;

/** One hour up or down, 12 → 1 and back; AM / PM stays as it is. */
export function stepHour(hhmm: string, delta: 1 | -1): string {
  const c = toClock(hhmm);
  return fromClock({ ...c, hour: ((c.hour - 1 + delta + 12) % 12) + 1 });
}

/** To the next (or previous) multiple of `step` minutes, wrapping inside the hour. */
export function stepMinute(hhmm: string, delta: 1 | -1, step = 5): string {
  const c = toClock(hhmm);
  const base = delta > 0 ? Math.floor(c.minute / step) + 1 : Math.ceil(c.minute / step) - 1;
  const next = (base * step + 60) % 60;
  return fromClock({ ...c, minute: next });
}

export const setPm = (hhmm: string, pm: boolean) => fromClock({ ...toClock(hhmm), pm });

/** "8:05 AM" */
export function clockText(hhmm: string): string {
  const c = toClock(hhmm);
  return `${c.hour}:${pad(c.minute)} ${c.pm ? 'PM' : 'AM'}`;
}

/** Earliest time allowed on `date`: a minute from `now` when it is today, midnight otherwise. */
export function minTime(date: string, today: string, now: Date): string {
  if (date !== today) return '00:00';
  const t = now.getTime() + 60_000;
  return dhakaYmd(t) === today ? dhakaHm(t) : '23:59';
}

/** `HH:MM` strings compare in time order. */
export const clampTime = (time: string, min: string) => (time < min ? min : time);

export const QUICK_TIMES = [
  { label: 'Morning', time: '08:00' },
  { label: 'Noon', time: '12:00' },
  { label: 'Afternoon', time: '16:00' },
  { label: 'Evening', time: '18:00' },
];
