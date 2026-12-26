/**
 * Pure attendance-sheet logic, ported from dashboard/src/pages/Admin/Attendence.tsx so the
 * rules match the web page exactly:
 * - only today (current month) is editable; past days are read-only;
 * - this page toggles present/absent only; "run-awayed" (set from Running Away) is never
 *   overwritten and cannot be toggled here;
 * - unmarked counts as absent when saving, but as "not marked" in the stats;
 * - saving sends every student of the class/section for today (POST /api/attendance with an `sms` block);
 * - each mark remembers the saved status it started from. When someone else saves another one
 *   meanwhile, that is a conflict: the user picks. Students not marked here keep what is saved.
 */
import type {
  AttendanceRecordRow,
  AttendanceStatus,
  AttendanceStudent,
  PublicSmsSettings,
  SaveAttendancePayload,
} from '@/lib/api/attendance';
import { fillSmsTemplate, smsDate } from '@/features/running-away/model';

export const MONTHS = [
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
] as const;

export type LocalEdits = Record<string, AttendanceStatus>;
/** Today's unsaved marks, and the saved status each one started from (null = none). */
export interface Marks {
  edits: LocalEdits;
  bases: Record<string, AttendanceStatus | null>;
}
export const NO_MARKS: Marks = { edits: {}, bases: {} };
export const cellKey = (studentId: number, day: number) => `${studentId}-${day}`;
const pad = (n: number) => String(n).padStart(2, '0');
export const isoDate = (year: number, month: number, day: number) =>
  `${year}-${pad(month + 1)}-${pad(day)}`;
export const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

export function buildMaps(records: readonly AttendanceRecordRow[], year: number, month: number) {
  const attendance: Record<string, AttendanceStatus> = {};
  const sent: Record<string, boolean> = {};
  const prefix = `${year}-${pad(month + 1)}`;
  for (const r of records) {
    if (!r.date.startsWith(prefix)) continue;
    const key = cellKey(r.student_id, parseInt(r.date.split('-')[2]!, 10));
    attendance[key] = r.status;
    sent[key] = r.send_msg;
  }
  return { attendance, sent };
}

/** Marks that still count: not those someone else saved the same, or marked as ran away. */
export const liveEdits = (edits: LocalEdits, saved: Record<string, AttendanceStatus>): LocalEdits =>
  Object.fromEntries(
    Object.entries(edits).filter(([k, v]) => saved[k] !== v && saved[k] !== 'run-awayed'),
  );

/** The marks after an edit: a new one starts from what is saved now. */
export function withEdits(
  prev: Marks,
  next: LocalEdits,
  saved: Record<string, AttendanceStatus>,
): Marks {
  const before = liveEdits(prev.edits, saved);
  const bases: Marks['bases'] = {};
  for (const k of Object.keys(next)) bases[k] = (k in before ? prev.bases[k] : saved[k]) ?? null;
  return { edits: next, bases };
}

/** Students marked here whose saved status someone else changed since. */
export const conflicted = (
  students: readonly AttendanceStudent[],
  marks: Marks,
  saved: Record<string, AttendanceStatus>,
  day: number,
): AttendanceStudent[] => {
  const live = liveEdits(marks.edits, saved);
  return students.filter((s) => {
    const k = cellKey(s.id, day);
    return k in live && (saved[k] ?? null) !== (marks.bases[k] ?? null);
  });
};

/** Settle conflicts: `mine` saves over the other status, otherwise the marks here are dropped. */
export function settle(
  marks: Marks,
  ids: readonly number[],
  mine: boolean,
  saved: Record<string, AttendanceStatus>,
  day: number,
): Marks {
  const out = { edits: { ...marks.edits }, bases: { ...marks.bases } };
  for (const id of ids) {
    const k = cellKey(id, day);
    if (mine) out.bases[k] = saved[k] ?? null;
    else {
      delete out.edits[k];
      delete out.bases[k];
    }
  }
  return out;
}

export const STATUS_WORD: Record<AttendanceStatus, string> = {
  present: 'present',
  absent: 'absent',
  'run-awayed': 'ran away',
};

export const recordedStatus = (
  edits: LocalEdits,
  saved: Record<string, AttendanceStatus>,
  studentId: number,
  day: number,
): AttendanceStatus | null =>
  edits[cellKey(studentId, day)] ?? saved[cellKey(studentId, day)] ?? null;

/** Toggle present/absent; an edit equal to the saved value (unmarked = absent) is dropped. */
export function applyToggle(
  edits: LocalEdits,
  saved: Record<string, AttendanceStatus>,
  studentId: number,
  day: number,
  present: boolean,
): LocalEdits {
  const key = cellKey(studentId, day);
  if (saved[key] === 'run-awayed') return edits;
  const next: AttendanceStatus = present ? 'present' : 'absent';
  const current = saved[key] ?? 'absent';
  if (next === current) {
    const { [key]: _removed, ...rest } = edits;
    return rest;
  }
  return { ...edits, [key]: next };
}

export const isMarkable = (
  s: AttendanceStudent,
  edits: LocalEdits,
  saved: Record<string, AttendanceStatus>,
  day: number,
) => s.available && recordedStatus(edits, saved, s.id, day) !== 'run-awayed';

export function setAll(
  students: readonly AttendanceStudent[],
  edits: LocalEdits,
  saved: Record<string, AttendanceStatus>,
  day: number,
  present: boolean,
): LocalEdits {
  return students
    .filter((s) => isMarkable(s, edits, saved, day))
    .reduce((acc, s) => applyToggle(acc, saved, s.id, day, present), edits);
}

export function dayStats(
  students: readonly AttendanceStudent[],
  edits: LocalEdits,
  saved: Record<string, AttendanceStatus>,
  day: number,
) {
  const out = { total: 0, present: 0, absent: 0, runAwayed: 0, notMarked: 0 };
  for (const s of students) {
    if (!s.available) continue;
    out.total++;
    const st = recordedStatus(edits, saved, s.id, day);
    if (!st) out.notMarked++;
    else if (st === 'present') out.present++;
    else if (st === 'run-awayed') out.runAwayed++;
    else out.absent++;
  }
  return out;
}

export function buildSavePayload(
  students: readonly AttendanceStudent[],
  marks: Marks,
  saved: Record<string, AttendanceStatus>,
  sel: { year: number; month: number; day: number; level: number; section: string },
): SaveAttendancePayload {
  const date = isoDate(sel.year, sel.month, sel.day);
  const edits = liveEdits(marks.edits, saved);
  return {
    date,
    level: sel.level,
    section: sel.section,
    year: sel.year,
    records: students.map((s) => {
      const k = cellKey(s.id, sel.day);
      const status = recordedStatus(edits, saved, s.id, sel.day) ?? 'absent';
      return {
        studentId: s.id,
        date,
        status,
        base: k in edits ? (marks.bases[k] ?? null) : status,
      };
    }),
  };
}

/**
 * SMS credits a save would spend (web Attendence.tsx smsEstimate): today's status of every
 * active student with a guardian phone who was not texted yet, for the statuses the school
 * texts. Only the current month sends. `segments` measures one message.
 */
export function attendanceSmsEstimate(
  students: readonly AttendanceStudent[],
  edits: LocalEdits,
  saved: Record<string, AttendanceStatus>,
  sent: Record<string, boolean>,
  settings: PublicSmsSettings | undefined,
  todayIso: string,
  day: number,
  segments: (text: string) => number,
): { count: number; cost: number } {
  if (!settings?.is_active || students.length === 0) return { count: 0, cost: 0 };
  let count = 0;
  let cost = 0;
  for (const s of students) {
    // Unmarked saves as absent.
    const status = recordedStatus(edits, saved, s.id, day) ?? 'absent';
    const wanted =
      (status === 'present' && settings.send_to_present) ||
      (status === 'absent' && settings.send_to_absent) ||
      (status === 'run-awayed' && settings.send_to_run_awayed);
    if (!wanted || sent[cellKey(s.id, day)] || !s.available || !s.has_phone) continue;
    const template =
      status === 'present'
        ? settings.present_template
        : status === 'absent'
          ? settings.absent_template
          : settings.run_awayed_template;
    if (!template) continue;
    cost += segments(
      fillSmsTemplate(template, {
        student_name: s.name,
        login_id: s.login_id,
        date: smsDate(todayIso),
        class: s.class,
        section: s.section,
        roll: s.roll,
        school_name: settings.school_name,
      }),
    );
    count++;
  }
  return { count, cost };
}

/** The class remembered on this device (shared by Attendance and Running Away); null when unset/invalid. */
export const parseStoredClass = (
  raw: string | null | undefined,
  classes: readonly number[],
): number | null => {
  if (raw == null || raw.trim() === '') return null;
  const n = Number(raw);
  return classes.includes(n) ? n : null;
};

/* ---------- Phone flow (take attendance for today) ---------- */

export type RowFilter = 'all' | 'absent' | 'unmarked';

/**
 * Set one cell for today on the phone. Unlike `applyToggle`, an explicit "absent" is kept for a
 * student with no saved record, so the list can tell "Absent" from "Not marked" (both save as
 * absent). An edit equal to the saved record is dropped; run-awayed cells never change here.
 */
export function markCell(
  edits: LocalEdits,
  saved: Record<string, AttendanceStatus>,
  studentId: number,
  day: number,
  status: 'present' | 'absent',
): LocalEdits {
  const key = cellKey(studentId, day);
  if (saved[key] === 'run-awayed') return edits;
  if (saved[key] === status) {
    const { [key]: _removed, ...rest } = edits;
    return rest;
  }
  return { ...edits, [key]: status };
}

/** A tap on a phone row: present becomes absent, anything else (absent or not marked) present. */
export const tapMakesPresent = (status: AttendanceStatus | null) => status !== 'present';

/** "Mark the rest present": every markable student with no status yet becomes present. */
export function markRestPresent(
  students: readonly AttendanceStudent[],
  edits: LocalEdits,
  saved: Record<string, AttendanceStatus>,
  day: number,
): LocalEdits {
  return students
    .filter(
      (s) => isMarkable(s, edits, saved, day) && recordedStatus(edits, saved, s.id, day) === null,
    )
    .reduce((acc, s) => markCell(acc, saved, s.id, day, 'present'), edits);
}

/** Rows for the phone list's filter chips. Inactive students only show under All. */
export function filterRows(
  students: readonly AttendanceStudent[],
  edits: LocalEdits,
  saved: Record<string, AttendanceStatus>,
  day: number,
  filter: RowFilter,
): AttendanceStudent[] {
  if (filter === 'all') return [...students];
  return students.filter((s) => {
    if (!s.available) return false;
    const st = recordedStatus(edits, saved, s.id, day);
    return filter === 'absent' ? st === 'absent' : st === null;
  });
}

/** Students roll call walks through, in list order: active and not run-awayed. */
export const rollCallQueue = (
  students: readonly AttendanceStudent[],
  edits: LocalEdits,
  saved: Record<string, AttendanceStatus>,
  day: number,
) => students.filter((s) => isMarkable(s, edits, saved, day));

/** What a save would store (the review sheet): unmarked students save as absent. */
export function reviewSummary(
  students: readonly AttendanceStudent[],
  edits: LocalEdits,
  saved: Record<string, AttendanceStatus>,
  day: number,
) {
  const absent: AttendanceStudent[] = [];
  const unmarked: AttendanceStudent[] = [];
  let present = 0;
  let runAwayed = 0;
  for (const s of students) {
    if (!s.available) continue;
    const st = recordedStatus(edits, saved, s.id, day);
    if (st === 'present') present++;
    else if (st === 'run-awayed') runAwayed++;
    else if (st === 'absent') absent.push(s);
    else unmarked.push(s);
  }
  return { present, runAwayed, absent, unmarked, absentAfterSave: absent.length + unmarked.length };
}

/**
 * Device key of one class's unsaved marks for today. One key per class (the date is inside the
 * draft), so old days never pile up in the device's small key store.
 */
export const draftKey = (level: number, section: string) => `attendance-draft-${level}${section}`;

/**
 * Compact draft for the device store (values there are limited to about 2 KB): the date and
 * the ids marked present / absent, e.g. `{"date":"2026-10-18","p":[1,3],"a":[2]}`. Marks that
 * replace a saved status also go in `bp` / `ba` (it was present / absent).
 */
export function serializeDraft({ edits, bases }: Marks, day: number, iso: string): string {
  const p: number[] = [];
  const a: number[] = [];
  const bp: number[] = [];
  const ba: number[] = [];
  for (const [key, value] of Object.entries(edits)) {
    const [id = NaN, d = NaN] = key.split('-').map(Number);
    if (d !== day) continue;
    if (value === 'present') p.push(id);
    else if (value === 'absent') a.push(id);
    if (bases[key] === 'present') bp.push(id);
    else if (bases[key] === 'absent') ba.push(id);
  }
  return JSON.stringify({
    date: iso,
    p,
    a,
    ...(bp.length ? { bp } : {}),
    ...(ba.length ? { ba } : {}),
  });
}

/**
 * Parse a stored draft for `iso` / `day`. Keeps only marks of known, markable students, and
 * drops marks that now equal the saved value (someone else saved meanwhile). A draft from
 * another day is ignored.
 */
export function parseDraft(
  raw: string | null | undefined,
  students: readonly AttendanceStudent[],
  saved: Record<string, AttendanceStatus>,
  day: number,
  iso: string,
): Marks {
  if (!raw) return NO_MARKS;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return NO_MARKS;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return NO_MARKS;
  const d = data as { date?: unknown; p?: unknown; a?: unknown; bp?: unknown; ba?: unknown };
  if (d.date !== iso) return NO_MARKS;
  const ids = (v: unknown) => new Set(Array.isArray(v) ? v.filter(Number.isInteger) : []);
  const present = ids(d.p);
  const absent = ids(d.a);
  const wasPresent = ids(d.bp);
  const wasAbsent = ids(d.ba);
  const bases: Marks['bases'] = {};
  let out: LocalEdits = {};
  for (const s of students) {
    const v = present.has(s.id) ? 'present' : absent.has(s.id) ? 'absent' : null;
    if (!v || !isMarkable(s, out, saved, day)) continue;
    out = markCell(out, saved, s.id, day, v);
    const k = cellKey(s.id, day);
    if (k in out)
      bases[k] = wasPresent.has(s.id) ? 'present' : wasAbsent.has(s.id) ? 'absent' : null;
  }
  return { edits: out, bases };
}

/** Today is one of the school's weekly off days: its name and the next school day. */
export interface OffDay {
  name: string;
  back: string | null;
}

/**
 * What the "today" view shows on a weekly off day: `off` (the off-day card instead of the roll),
 * `makeup` (the roll, after "Take attendance anyway", with Undo) or `recorded` (the roll: marks
 * already exist for today, saved or unsaved, so nothing hides them). Null on a school day.
 */
export function offDayView({
  offDay,
  anyway,
  students,
  saved,
  edits,
  day,
}: {
  offDay: OffDay | null;
  anyway: boolean;
  students: readonly { id: number }[];
  saved: Record<string, AttendanceStatus>;
  edits: LocalEdits;
  day: number;
}): 'off' | 'makeup' | 'recorded' | null {
  if (!offDay) return null;
  if (students.some((s) => recordedStatus(edits, saved, s.id, day) !== null)) return 'recorded';
  return anyway ? 'makeup' : 'off';
}

/**
 * Days the read-only month sheet shows: day 1 up to today in the current month, every day of a
 * past month, none of a month still to come.
 */
export function sheetDays(year: number, month: number, now: Date): number[] {
  const ym = year * 12 + month;
  const nowYm = now.getFullYear() * 12 + now.getMonth();
  if (ym > nowYm) return [];
  const last = ym === nowYm ? now.getDate() : daysInMonth(year, month);
  return Array.from({ length: last }, (_, i) => i + 1);
}

/**
 * A student's present share over the shown days, as the month sheet's last column ("92%"):
 * present and ran away (they came that morning) over every marked day; "–" with no marks.
 */
export function presentShare(
  saved: Record<string, AttendanceStatus>,
  studentId: number,
  days: readonly number[],
): string {
  let marked = 0;
  let present = 0;
  for (const d of days) {
    const s = saved[cellKey(studentId, d)];
    if (!s) continue;
    marked++;
    if (s !== 'absent') present++;
  }
  return marked ? `${Math.round((present / marked) * 100)}%` : '–';
}

/** Roll call's done line: "28 present, 4 absent, 1 skipped". */
export function rollCallSummary(s: { present: number; absent: number; unmarked: number }): string {
  return `${s.present} present, ${s.absent} absent${s.unmarked ? `, ${s.unmarked} skipped` : ''}`;
}

/** "9:14 AM": the time on the saved banner (no Intl, which Hermes may not fully have). */
export function clockTime(d: Date): string {
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * The review's SMS line: "Texts about 4 guardians, about 8 credits. Balance 1,240." With a
 * balance below the cost it ends "Not enough credits."; with no texts, "No texts for this save."
 */
export function reviewSmsLine(count: number, cost: number, balance: number | null): string {
  if (cost <= 0) return 'No texts for this save.';
  const who = `Texts about ${count} ${count === 1 ? 'guardian' : 'guardians'}, about ${cost} ${cost === 1 ? 'credit' : 'credits'}.`;
  if (balance === null) return who;
  return `${who} Balance ${balance.toLocaleString('en-US')}.${balance < cost ? ' Not enough credits.' : ''}`;
}
