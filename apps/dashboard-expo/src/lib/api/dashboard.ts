/**
 * The admin home in one request (apps/server/src/modules/dashboard, admin only, school from the
 * host):
 *
 *   GET /api/dashboard?days=7|15|30&date=YYYY-MM-DD
 *     overview   quickStats, announcements, events, examSchedule
 *     attendance daily present/absent/run_awayed series for `days`
 *     attention  classes with no attendance today, today's holiday or weekly off day, gallery
 *                photos waiting for review
 *     fees       collection summary for `date`
 *     sms        SMS balance
 *   Only `overview` is required; a part that failed on the server is null.
 */
import type { ApiClient } from './client';
import { ApiError } from './errors';
import { parseSummary, type FeeSummary } from './fees';
import { parseBalance, type SmsBalance } from './sms';

export type AttendanceRange = 7 | 15 | 30;
export const ATTENDANCE_RANGES: readonly AttendanceRange[] = [7, 15, 30];

export interface AttendancePoint {
  name: string;
  present: number;
  absent: number;
  run_awayed: number;
  sort_date: string;
  /** The school was closed that day: a holiday, else one of its weekly off days. */
  off: 'holiday' | 'weekly' | null;
}

export interface DashboardOverview {
  quickStats: { students: number; teachers: number; events: number };
  announcements: { id: number; title: string; date: string; url: string | null }[];
  events: { id: number; title: string; date: string; location: string | null }[];
  examSchedule: { name: string; start_date: string; end_date: string }[];
}

export const DASHBOARD_PATHS = { all: '/api/dashboard' } as const;

/** What the admin home shows, from one response. */
export interface DashboardHome {
  overview: DashboardOverview;
  attendance: AttendancePoint[];
  attention: DashboardAttention | null;
  fees: FeeSummary | null;
  sms: SmsBalance | null;
}

export interface DashboardAttention {
  /** Today in the school's time zone, YYYY-MM-DD. */
  date: string;
  holiday: string | null;
  /** Weekday name ("Saturday") when today is one of the school's weekly off days. */
  weeklyOff: string | null;
  attendance: {
    classes: number;
    marked: number;
    missing: { level: number; section: string }[];
  };
  galleryPending: number;
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const optStr = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
const recs = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : []);
const parseError = (path: string) =>
  new ApiError({ kind: 'parse', message: 'Unexpected dashboard response.', path });

export function parseDashboardOverview(value: unknown): DashboardOverview {
  if (!isRec(value) || !isRec(value.quickStats)) throw parseError(DASHBOARD_PATHS.all);
  const q = value.quickStats;
  return {
    quickStats: { students: num(q.students), teachers: num(q.teachers), events: num(q.events) },
    announcements: recs(value.announcements).map((a) => ({
      id: num(a.id),
      title: str(a.title),
      date: str(a.date),
      url: optStr(a.url),
    })),
    events: recs(value.events).map((e) => ({
      id: num(e.id),
      title: str(e.title),
      date: str(e.date),
      location: optStr(e.location),
    })),
    examSchedule: recs(value.examSchedule).map((e) => ({
      name: str(e.name),
      start_date: str(e.start_date),
      end_date: str(e.end_date),
    })),
  };
}

export function parseAttendanceSeries(value: unknown): AttendancePoint[] {
  if (!Array.isArray(value)) throw parseError(DASHBOARD_PATHS.all);
  return recs(value).map((p) => ({
    name: str(p.name),
    present: num(p.present),
    absent: num(p.absent),
    run_awayed: num(p.run_awayed),
    sort_date: str(p.sort_date),
    off: p.off === 'holiday' || p.off === 'weekly' ? p.off : null,
  }));
}

export function parseDashboardAttention(value: unknown): DashboardAttention {
  if (!isRec(value) || !isRec(value.attendance)) throw parseError(DASHBOARD_PATHS.all);
  const a = value.attendance;
  return {
    date: str(value.date),
    holiday: optStr(value.holiday),
    weeklyOff: optStr(value.weeklyOff),
    attendance: {
      classes: num(a.classes),
      marked: num(a.marked),
      missing: recs(a.missing).map((m) => ({ level: num(m.level), section: str(m.section) })),
    },
    galleryPending: num(value.galleryPending),
  };
}

export type ExamStatus = 'Ongoing' | 'Upcoming' | 'Completed';
const STATUS_ORDER: Record<ExamStatus, number> = { Ongoing: 0, Upcoming: 1, Completed: 2 };

export function examStatus(e: { start_date: string; end_date: string }, now: Date): ExamStatus {
  if (new Date(e.start_date) > now) return 'Upcoming';
  if (new Date(e.end_date) >= now) return 'Ongoing';
  return 'Completed';
}

/** Same ordering as the web page: Ongoing, Upcoming, Completed (stable within a group). */
export function sortExams<T extends { start_date: string; end_date: string }>(
  exams: T[],
  now: Date,
) {
  return exams
    .map((e) => ({ ...e, status: examStatus(e, now) }))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
}

/** Latest day's attendance rate, as the web KPI: null when there is no data. */
export function latestAttendance(series: AttendancePoint[]) {
  const latest = series.at(-1);
  if (!latest) return null;
  const total = latest.present + latest.absent + latest.run_awayed;
  return {
    latest,
    total,
    rate: total ? Math.round((latest.present / total) * 100) : null,
  };
}

/** An optional part: absent (the server could not build it) or malformed → null. */
function optionalPart<T>(value: unknown, parse: (v: unknown) => T): T | null {
  if (value == null) return null;
  try {
    return parse(value);
  } catch {
    return null;
  }
}

export function parseDashboard(value: unknown): DashboardHome {
  if (!isRec(value)) throw parseError(DASHBOARD_PATHS.all);
  return {
    overview: parseDashboardOverview(value.overview),
    attendance: parseAttendanceSeries(value.attendance),
    attention: optionalPart(value.attention, parseDashboardAttention),
    fees: optionalPart(value.fees, parseSummary),
    sms: optionalPart(value.sms, parseBalance),
  };
}

export function createDashboardApi(client: ApiClient) {
  return {
    /** `date`: the school's today (YYYY-MM-DD), for the fee summary. */
    async get(days: AttendanceRange, date: string, signal?: AbortSignal) {
      return parseDashboard(
        await client.get<unknown>(DASHBOARD_PATHS.all, { query: { days, date }, signal }),
      );
    },
  };
}

export type DashboardApi = ReturnType<typeof createDashboardApi>;
