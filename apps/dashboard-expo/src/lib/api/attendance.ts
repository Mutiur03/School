/**
 * Attendance endpoints (admin + teacher), served by apps/server/src/modules/attendance/ and
 * apps/server/src/modules/student/.
 *
 *   GET  /api/students/attendance-overview  ?year&level&section -> enrolled students
 *   GET  /api/attendance                    ?month(0-11)&year&level&section -> month records
 *   GET  /api/attendance/stats              ?date&level&section&year -> today's counts + SMS
 *   POST /api/attendance                    { records, sms?: { date, level, section, year } }
 *   GET  /api/attendance/sheets             ?year&month(1-12)&level&section -> monthly sheet PDF
 *   GET  /api/attendance/today              -> each class/section, done today or not (picker)
 *   GET  /api/sms/settings/public            -> SMS on/off, templates, balance (Running away)
 *
 * The school is never sent: the server takes it from the session/host (RLS).
 */
import type { ApiClient } from './client';
import { ApiError } from './errors';

export type AttendanceStatus = 'present' | 'absent' | 'run-awayed';

export interface AttendanceStudent {
  id: number;
  name: string;
  class: number;
  section: string;
  roll: number;
  enrollment_id: number;
  /** Student login id (stringified BigInt), used in SMS templates. */
  login_id: string;
  available: boolean;
  has_phone: boolean;
}

/** GET /api/sms/settings/public (admin + teacher): what an attendance save will text. */
export interface PublicSmsSettings {
  is_active: boolean;
  send_to_present: boolean;
  send_to_absent: boolean;
  send_to_run_awayed: boolean;
  present_template: string;
  absent_template: string;
  run_awayed_template: string;
  /** Estimated SMS credits left. */
  sms_balance: number;
  school_name: string;
}

export interface AttendanceRecordRow {
  id: number;
  student_id: number;
  /** YYYY-MM-DD (school calendar date). */
  date: string;
  status: AttendanceStatus;
  send_msg: boolean;
}

export interface AttendanceDayStats {
  present: number;
  absent: number;
  runAwayed: number;
  sms: { successful: number; failed: number; pending: number };
}

export interface ClassSelection {
  year: number;
  level: number;
  section: string;
}

export interface SaveAttendancePayload extends ClassSelection {
  date: string;
  records: {
    studentId: number;
    date: string;
    status: AttendanceStatus;
    /** The saved status this mark started from; equal to `status` when it wasn't marked here. */
    base: AttendanceStatus | null;
  }[];
}

export interface SaveAttendanceResult {
  processed: number;
  present: number;
  absent: number;
  smsError: string | null;
  /** Students left alone because someone else changed them meanwhile. */
  conflicts: number[];
}

/** GET /api/attendance/today: classes and sections with students this year, done today or not. */
export interface AttendanceToday {
  /** YYYY-MM-DD, the school's day. */
  date: string;
  classes: { level: number; section: string; done: boolean }[];
}

export const ATTENDANCE_PATHS = {
  overview: '/api/students/attendance-overview',
  records: '/api/attendance',
  stats: '/api/attendance/stats',
  save: '/api/attendance',
  smsPublic: '/api/sms/settings/public',
  sheetPdf: '/api/attendance/sheets',
  today: '/api/attendance/today',
} as const;

const num = (v: unknown, fallback = 0) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
};
const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null;
const STATUSES: readonly string[] = ['present', 'absent', 'run-awayed'];

function list(value: unknown, path: string): Record<string, any>[] {
  if (!Array.isArray(value)) {
    throw new ApiError({ kind: 'parse', message: 'Unexpected attendance response.', path });
  }
  return value.filter(isObj);
}

export function parseOverview(value: unknown): AttendanceStudent[] {
  return list(value, ATTENDANCE_PATHS.overview).map((s) => ({
    id: num(s.id),
    name: String(s.name ?? ''),
    class: num(s.class),
    section: String(s.section ?? ''),
    roll: num(s.roll),
    enrollment_id: num(s.enrollment_id),
    login_id: s.login_id == null ? '' : String(s.login_id),
    available: s.available !== false,
    has_phone: s.has_phone !== false,
  }));
}

export function parseRecords(value: unknown): AttendanceRecordRow[] {
  return list(value, ATTENDANCE_PATHS.records)
    .map((r) => ({
      id: num(r.id),
      student_id: num(r.student_id),
      date: String(r.date ?? ''),
      status: String(r.status ?? '').trim() as AttendanceStatus,
      send_msg: !!r.send_msg,
    }))
    .filter((r) => STATUSES.includes(r.status) && /^\d{4}-\d{2}-\d{2}$/.test(r.date));
}

export function parseStats(value: unknown): AttendanceDayStats {
  const v = isObj(value) ? value : {};
  const sms = isObj(v.sms) ? v.sms : {};
  return {
    present: num(v.present),
    absent: num(v.absent),
    runAwayed: num(v.runAwayed),
    sms: { successful: num(sms.successful), failed: num(sms.failed), pending: num(sms.pending) },
  };
}

export function parseToday(value: unknown): AttendanceToday {
  const v = isObj(value) ? value : {};
  const classes = Array.isArray(v.classes) ? v.classes.filter(isObj) : [];
  return {
    date: typeof v.date === 'string' ? v.date : '',
    classes: classes.map((c) => ({
      level: num(c.level),
      section: String(c.section ?? '').trim(),
      done: c.done === true,
    })),
  };
}

export function parseSmsPublic(value: unknown): PublicSmsSettings {
  const v = isObj(value) ? value : {};
  const str = (x: unknown) => (typeof x === 'string' ? x : '');
  return {
    is_active: !!v.is_active,
    send_to_present: !!v.send_to_present,
    send_to_absent: !!v.send_to_absent,
    send_to_run_awayed: !!v.send_to_run_awayed,
    present_template: str(v.present_template),
    absent_template: str(v.absent_template),
    run_awayed_template: str(v.run_awayed_template),
    sms_balance: num(v.sms_balance),
    school_name: str(v.school_name),
  };
}

export function createAttendanceApi(client: ApiClient) {
  return {
    async students(sel: ClassSelection, signal?: AbortSignal) {
      const data = await client.get<unknown>(ATTENDANCE_PATHS.overview, {
        query: { year: sel.year, level: sel.level, section: sel.section },
        signal,
      });
      return parseOverview(data);
    },
    /** `month` is 0-11, as the server and the web page expect. */
    async records(sel: ClassSelection & { month: number }, signal?: AbortSignal) {
      const data = await client.get<unknown>(ATTENDANCE_PATHS.records, {
        query: { month: sel.month, year: sel.year, level: sel.level, section: sel.section },
        signal,
      });
      return parseRecords(data);
    },
    async stats(sel: ClassSelection & { date: string }, signal?: AbortSignal) {
      const data = await client.get<unknown>(ATTENDANCE_PATHS.stats, {
        query: { date: sel.date, level: sel.level, section: sel.section, year: sel.year },
        signal,
      });
      return parseStats(data);
    },
    /** Monthly attendance sheet PDF of one class and section (month is 0-11). */
    sheetPdf: (p: { year: number; month: number; level: number; section: string }) =>
      client.get<ArrayBuffer>(ATTENDANCE_PATHS.sheetPdf, {
        query: { year: p.year, month: p.month + 1, level: p.level, section: p.section },
        responseType: 'arrayBuffer',
        timeoutMs: 130_000,
      }),
    /** Which classes and sections already have attendance saved today. */
    async today(signal?: AbortSignal) {
      return parseToday(await client.get<unknown>(ATTENDANCE_PATHS.today, { signal }));
    },
    async smsSettings(signal?: AbortSignal) {
      return parseSmsPublic(await client.get<unknown>(ATTENDANCE_PATHS.smsPublic, { signal }));
    },
    async saveAndSend(payload: SaveAttendancePayload): Promise<SaveAttendanceResult> {
      const { date, level, section, year, records } = payload;
      const data = await client.post<unknown>(
        ATTENDANCE_PATHS.save,
        { records, sms: { date, level, section, year } },
        { timeoutMs: 60_000 },
      );
      const v = isObj(data) ? data : {};
      return {
        processed: num(v.processed),
        present: num(v.present),
        absent: num(v.absent),
        smsError: typeof v.smsError === 'string' && v.smsError ? v.smsError : null,
        conflicts: Array.isArray(v.conflicts) ? v.conflicts.filter(Number.isInteger) : [],
      };
    },
  };
}

export type AttendanceApi = ReturnType<typeof createAttendanceApi>;
