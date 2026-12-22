/**
 * Pure helpers behind the teacher home: attendance and marks progress of the teacher's own
 * classes, the line under the greeting, "Coming up", and the filters the class links hand to the
 * shared pages. Free of React so it can be unit tested.
 */
import { entrySubjects } from '@/features/marks/entry';
import { savedProgress, yearExams } from '@/features/marks/view';
import { noticeDay } from '@/features/notices/model';
import { dayParts } from '@/features/overview/model';
import { classSectionLabel } from '@/features/school-classes/model';
import { WEEKDAY_NAMES, isOffDate, weekdayOf } from '@/features/school/weekly-off-model';
import type { ClassMarksRow, Exam, Holiday, RosterStudent, SchoolEvent, Subject } from '@/lib/api';
import type { AttendanceDayStats } from '@/lib/api/attendance';

export interface HomeMarks {
  exam: string;
  year: number;
  /** Subjects with a mark for every student who takes them. */
  done: number;
  total: number;
  resultDate: string;
  /** First subject still missing marks, so Marks entry opens on it. */
  nextSubjectId: number | null;
}

export interface HomeClass {
  cls: number;
  section: string;
  /** null while it couldn't be read. */
  students: number | null;
  /** Attendance is saved for today. */
  done: boolean;
  stats: AttendanceDayStats | null;
  marks: HomeMarks | null;
}

export interface HomeNotice {
  id: number;
  title: string;
  created_at: string;
}

/** Everything the teacher home shows, also kept on the device for a quick or offline start. */
export interface TeacherHome {
  /** YYYY-MM-DD the attendance figures are for. */
  date: string;
  classes: HomeClass[];
  holidays: Pick<Holiday, 'id' | 'title' | 'start_date' | 'end_date' | 'is_optional'>[];
  exams: Pick<
    Exam,
    'id' | 'exam_name' | 'levels' | 'start_date' | 'end_date' | 'result_date' | 'visible'
  >[];
  events: Pick<SchoolEvent, 'id' | 'title' | 'date' | 'location'>[];
  notices: HomeNotice[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The exam whose marks are being entered for a class: the latest started one, results not out. */
export function currentExam(
  exams: readonly Exam[],
  year: number,
  cls: number,
  today: string,
): Exam | null {
  const started = yearExams(exams, year).filter(
    (e) => e.levels.includes(cls) && e.start_date <= today,
  );
  const last = started[started.length - 1];
  return last && !last.visible ? last : null;
}

/** How many subjects of a class have every mark in. null when there is nothing to count. */
export function marksProgress(p: {
  exam: Exam;
  cls: number;
  year: number;
  subjects: readonly Subject[];
  /** Students of this class and section. */
  students: readonly RosterStudent[];
  rows: readonly ClassMarksRow[];
}): HomeMarks | null {
  const subjects = entrySubjects(p.subjects, p.cls, p.year, '');
  const progress = savedProgress(subjects, p.students, p.rows);
  // A subject nobody in this section takes (another group's) doesn't count.
  const mine = subjects.filter((s) => (progress.get(s.id)?.total ?? 0) > 0);
  if (!mine.length) return null;
  const left = mine.filter((s) => progress.get(s.id)?.tone !== 'done');
  return {
    exam: p.exam.exam_name,
    year: p.year,
    done: mine.length - left.length,
    total: mine.length,
    resultDate: p.exam.result_date,
    nextSubjectId: left[0]?.id ?? null,
  };
}

export const marksLine = (m: HomeMarks, today: string) =>
  m.done === m.total
    ? `All ${plural(m.total, 'subject')} ${m.total === 1 ? 'is' : 'are'} in`
    : `${m.done} of ${plural(m.total, 'subject')} ${m.done === 1 ? 'is' : 'are'} in${
        m.resultDate >= today ? ` · results on ${dayParts(m.resultDate).short}` : ''
      }`;

/** "2 guardians texted", with failed texts apart. null when no text is due or sent. */
export function smsText(s: AttendanceDayStats): { text: string; failed: string | null } | null {
  const { successful, pending, failed } = s.sms;
  const parts = [
    successful ? `${plural(successful, 'guardian')} texted` : '',
    pending ? `${plural(pending, 'text')} on the way` : '',
  ].filter(Boolean);
  if (!parts.length && !failed) return null;
  return { text: parts.join(' · '), failed: failed ? `${plural(failed, 'text')} failed` : null };
}

/* ---------------------------------------------------------------- the day */

const nextDay = (ymd: string) => {
  const t = Date.parse(`${ymd}T00:00:00Z`);
  return new Date(t + 86_400_000).toISOString().slice(0, 10);
};

type HolidayLike = TeacherHome['holidays'][number];
const holidayOn = (list: readonly HolidayLike[], ymd: string) =>
  list.find((h) => !h.is_optional && h.start_date <= ymd && h.end_date >= ymd) ?? null;

export interface OffToday {
  /** "Christmas Day. Classes are back on Sunday." */
  text: string;
}

/** Today is a holiday or a weekly off day: no attendance is due. */
export function offToday(
  today: string,
  offDays: readonly number[],
  holidays: readonly HolidayLike[],
): OffToday | null {
  const holiday = holidayOn(holidays, today);
  if (!holiday && !isOffDate(today, offDays)) return null;
  let back: string | null = null;
  let d = today;
  for (let i = 1; i <= 90 && !back; i++) {
    d = nextDay(d);
    if (!isOffDate(d, offDays) && !holidayOn(holidays, d))
      back = i < 7 ? WEEKDAY_NAMES[weekdayOf(d)]! : dayParts(d).short;
  }
  const name = holiday?.title ?? `${WEEKDAY_NAMES[weekdayOf(today)]} is a weekly off day`;
  return { text: `${name}.${back ? ` Classes are back on ${back}.` : ''}` };
}

/** The line under the greeting. */
export function homeLine(
  classes: readonly Pick<HomeClass, 'cls' | 'section' | 'done'>[],
  off: boolean,
): string {
  if (off) return 'No classes today.';
  if (!classes.length) return 'Welcome back.';
  const left = classes.filter((c) => !c.done).map((c) => classSectionLabel(c.cls, c.section));
  if (left.length > 2) return `Attendance is still to take for ${left.length} of your classes.`;
  if (left.length) return `Attendance is still to take for ${left.join(' and ')}.`;
  if (classes.length === 1)
    return `Attendance is in for ${classSectionLabel(classes[0]!.cls, classes[0]!.section)}.`;
  return `Attendance is in for ${classes.length === 2 ? 'both' : 'all'} your classes.`;
}

/* -------------------------------------------------------------- coming up */

export interface ComingItem {
  key: string;
  date: string;
  title: string;
  sub: string;
  chip: string | null;
}

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const soonChip = (today: string, date: string): string | null => {
  const n = daysBetween(today, date);
  if (n < 0 || n > 3) return null;
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`;
};

/** "Class Six to Nine" for a run of three or more, else "Class Six, Class Nine". */
export function levelsText(levels: readonly number[]): string {
  const ls = [...new Set(levels)].sort((a, b) => a - b);
  if (!ls.length) return '';
  const first = classSectionLabel(ls[0]!);
  const last = classSectionLabel(ls[ls.length - 1]!);
  if (ls.length > 2 && ls[ls.length - 1]! - ls[0]! === ls.length - 1)
    return `${first} to ${last.replace(/^Class /, '')}`;
  return ls.length > 3
    ? plural(ls.length, 'class', 'classes')
    : ls.map((l) => classSectionLabel(l)).join(', ');
}

/** Holidays, exams, result days and events from today on, soonest first. */
export function comingUp(
  home: Pick<TeacherHome, 'holidays' | 'exams' | 'events'>,
  today: string,
  limit: number,
): ComingItem[] {
  const out: ComingItem[] = [];
  for (const h of home.holidays) {
    if (h.start_date <= today) continue; // today's own holiday has its card
    const kind = h.is_optional ? 'Optional holiday' : 'Holiday';
    out.push({
      key: `holiday-${h.id}`,
      date: h.start_date,
      title: h.title,
      sub:
        h.end_date > h.start_date
          ? `${kind} · ${dayParts(h.start_date).short} to ${dayParts(h.end_date).short}`
          : `${kind} · ${WEEKDAY_NAMES[weekdayOf(h.start_date)] ?? ''}`,
      chip: soonChip(today, h.start_date),
    });
  }
  for (const e of home.exams) {
    if (e.end_date >= today)
      out.push({
        key: `exam-${e.id}`,
        date: e.start_date,
        title: e.exam_name,
        sub: `${dayParts(e.start_date).short} to ${dayParts(e.end_date).short}`,
        chip: e.start_date <= today ? 'Ongoing' : soonChip(today, e.start_date),
      });
    else if (!e.visible && e.result_date >= today)
      out.push({
        key: `result-${e.id}`,
        date: e.result_date,
        title: `${e.exam_name} results`,
        sub: levelsText(e.levels),
        chip: soonChip(today, e.result_date),
      });
  }
  for (const e of home.events) {
    if (e.date < today) continue;
    out.push({
      key: `event-${e.id}`,
      date: e.date,
      title: e.title,
      sub: e.location ? `Event · ${e.location}` : 'Event',
      chip: soonChip(today, e.date),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit);
}

/** "Today" or "18 Dec". */
export const noticeDate = (n: Pick<HomeNotice, 'created_at'>, today: string) => {
  const day = noticeDay(n);
  return day === today ? 'Today' : dayParts(day).short;
};

/* ------------------------------------------------------------- open a class */

const parsed = (raw: string | null | undefined): Record<string, unknown> => {
  try {
    const v: unknown = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** What Marks entry remembers on this device, set to this class (it reopens on that). */
export const marksFilters = (c: Pick<HomeClass, 'cls' | 'section'>, m: HomeMarks) =>
  JSON.stringify({
    year: m.year,
    examName: m.exam,
    cls: c.cls,
    section: c.section,
    subjectId: m.nextSubjectId,
  });

/** What Results remembers on this device, moved to this class; the exam stays as last used. */
export const resultsFilters = (
  c: Pick<HomeClass, 'cls' | 'section'>,
  year: number,
  saved: string | null | undefined,
) => {
  const s = parsed(saved);
  const exam = s.year === year && typeof s.exam === 'string' ? s.exam : '';
  return JSON.stringify({ year, exam, cls: c.cls, section: c.section, group: '' });
};
