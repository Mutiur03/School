/**
 * Wording and small rules for the student pop-ups (mockup "Student form and pop-ups"): the add /
 * edit form banner and roll hints, the import preview and row problems, the new-password sheet
 * and the "Set 4th subject for a class" preview. Pure, so the node tests can cover them.
 */
import type { FourthSubjectGroupCount } from '@/lib/api';
import { shortClass } from '../list/model';

const n = (x: number) => x.toLocaleString('en-US');
const students = (x: number) => `${n(x)} ${x === 1 ? 'student' : 'students'}`;

// ---- add / edit form ------------------------------------------------------------------------

/** "Fix 2 fields to add the student. They’re marked in red." (null when nothing is wrong). */
export function fixBanner(count: number, adding: boolean): string | null {
  if (count <= 0) return null;
  const what = count === 1 ? 'one field' : `${n(count)} fields`;
  return `Fix ${what} ${adding ? 'to add the student' : 'to save'}. ${count === 1 ? 'It’s' : 'They’re'} marked in red.`;
}

/** The next roll after the highest one in a class and section (1 when it is empty). */
export const nextFreeRoll = (highest: number | null | undefined) => (highest ?? 0) + 1;

/** "Next free roll in Class Ten A: 41". */
export const rollHint = (place: string, next: number) => `Next free roll in ${place}: ${n(next)}`;

/** "Roll 12 in Class Ten A is Nusrat Jahan. Next free roll: 41." */
export const rollTaken = (roll: number, place: string, holder: string, next: number) =>
  `Roll ${n(roll)} in ${place} is ${holder}. Next free roll: ${n(next)}.`;

const WHO: Record<string, string> = {
  name: 'the student’s full name',
  father_name: 'the father’s name',
  mother_name: 'the mother’s name',
  father_phone: 'the father’s phone number',
  roll: 'the roll number',
  dob: 'the date of birth as DD/MM/YYYY',
};
const PICK: Record<string, string> = {
  class: 'Pick the class.',
  section: 'Pick the section.',
  religion: 'Pick the religion.',
  group: 'Pick the group.',
};

/**
 * Plain words for a check message from the shared student schema, by field: "Father phone must
 * be 11 digits and start with 01" becomes "Use 11 digits starting with 01, like 01712345678."
 * Anything it doesn't know is passed through.
 */
export function friendlyError(field: string, message: string): string {
  if (PICK[field]) return PICK[field];
  if (/required/i.test(message) && WHO[field]) return `Write ${WHO[field]}.`;
  if (field === 'father_phone' || field === 'mother_phone')
    return 'Use 11 digits starting with 01, like 01712345678.';
  if (field === 'dob') return 'Write a real date as DD/MM/YYYY, like 03/05/2012.';
  if (field === 'roll') return 'Use a number from 1 to 999999.';
  if (/at least 2/.test(message)) return 'Write at least 2 letters.';
  if (field === 'name' || field === 'father_name' || field === 'mother_name')
    return 'Use letters only, as on the birth certificate.';
  if (['village', 'post_office', 'upazila', 'district'].includes(field))
    return 'Use letters, numbers and spaces only.';
  return message;
}

// ---- import -----------------------------------------------------------------------------------

export interface RowProblem {
  /** Spreadsheet row (header is row 1), or null for a problem with the whole file. */
  row: number | null;
  /** Column name, or '' when the message is about the row or file. */
  col: string;
  text: string;
}

/** Column names a parse message can start with (the template's own headers). */
const COLUMN = /^([a-z_]+): (.+)$/;

/**
 * The import check's messages as one problem per row and column: "Row 7: father_phone: … |
 * dob: …" becomes two problems on row 7; a message about the whole file has no row.
 */
export function rowProblems(errors: readonly string[]): RowProblem[] {
  return errors.flatMap((e): RowProblem[] => {
    const m = /^Row (\d+): (.+)$/.exec(e);
    if (!m) return [{ row: null, col: '', text: e }];
    const row = Number(m[1]);
    return m[2]!.split(' | ').map((part) => {
      const c = COLUMN.exec(part);
      if (c) return { row, col: c[1]!, text: c[2]! };
      if (/^Group is required/.test(part)) return { row, col: 'group', text: part };
      return { row, col: '', text: part };
    });
  });
}

/** "3 rows to fix" / "The file needs fixing". */
export function problemLine(problems: readonly RowProblem[]): string {
  const rows = new Set(problems.filter((p) => p.row !== null).map((p) => p.row));
  if (!rows.size) return 'The file needs fixing';
  return `${n(rows.size)} ${rows.size === 1 ? 'row' : 'rows'} to fix`;
}

/**
 * Rolls used twice in one class and section of the file: "Roll 8 is used twice, in rows 9 and
 * 19." Rows count like the sheet (header is row 1).
 */
export function duplicateRolls(
  rows: readonly { class: string; section: string; roll: string }[],
): RowProblem[] {
  const seen = new Map<string, number[]>();
  rows.forEach((r, i) => {
    if (!r.roll.trim()) return;
    const key = `${r.class.trim()}|${r.section.trim().toUpperCase()}|${Number(r.roll)}`;
    seen.set(key, [...(seen.get(key) ?? []), i + 2]);
  });
  return [...seen].flatMap(([key, at]) => {
    if (at.length < 2) return [];
    const roll = key.split('|')[2];
    const times = at.length === 2 ? 'twice' : `${at.length} times`;
    const list = `${at.slice(0, -1).join(', ')} and ${at[at.length - 1]}`;
    return [
      {
        row: at[at.length - 1]!,
        col: 'roll',
        text: `Roll ${roll} is used ${times}, in rows ${list}.`,
      },
    ];
  });
}

type ImportedPlace = { class: string; section: string };

/**
 * Where the imported students go: "All 42 go to Class Six A, session 2026." or, for a file with
 * several classes, "They go to 3 classes: Six A (20), Six B (12) and Seven A (10)."
 */
export function importWhere(rows: readonly ImportedPlace[], year: number): string {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const cls = Number(r.class);
    const label = Number.isFinite(cls) ? shortClass(cls) : r.class;
    const key = r.section.trim() ? `${label} ${r.section.trim()}` : label;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const places = [...counts];
  if (places.length === 1)
    return `All ${n(rows.length)} go to Class ${places[0]![0]}, session ${year}.`;
  const shown = places.slice(0, 4).map(([p, c]) => `${p} (${n(c)})`);
  const rest = places.length - shown.length;
  const list =
    rest > 0
      ? `${shown.join(', ')} and ${rest} more`
      : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
  return `They go to ${places.length} classes for session ${year}: ${list}.`;
}

// ---- passwords --------------------------------------------------------------------------------

/** Login ID and new password from the one-student password sheet (null if it isn't there). */
export function passwordFromSheet(
  rows: readonly (readonly string[])[],
): { loginId: string; password: string } | null {
  const [head = [], first] = rows;
  const col = (name: string) => head.findIndex((h) => h.trim().toLowerCase() === name);
  const id = col('login id');
  const pw = col('new password');
  if (id < 0 || pw < 0 || !first) return null;
  const loginId = (first[id] ?? '').trim();
  const password = (first[pw] ?? '').trim();
  return loginId && password ? { loginId, password } : null;
}

/** "new_passwords_7B.xlsx" when the list shows one class, else "new_passwords.xlsx". */
export const passwordsFileName = (place: string | null) =>
  place ? `new_passwords_${place.replace(/\s+/g, '')}.xlsx` : 'new_passwords.xlsx';

// ---- 4th subject for a class ------------------------------------------------------------------

/** Students in this group, and how many have this subject (null = no 4th subject). */
export function groupNumbers(
  counts: readonly FourthSubjectGroupCount[],
  group: string,
  subjectId?: number | null,
) {
  const g = counts.find((x) => x.group === group);
  const total = g?.total ?? 0;
  const have =
    subjectId === undefined ? 0 : (g?.subjects.find((s) => s.subjectId === subjectId)?.count ?? 0);
  return { total, have };
}

/** Under each subject: "31 of 48 have it now" / "Nobody has it yet". */
export const subjectHint = (have: number, total: number) =>
  have > 0 ? `${n(have)} of ${n(total)} have it now` : 'Nobody has it yet';

/**
 * The blue line before setting: "All 48 Science students in Class Nine get Higher Math. 17 of
 * them have another subject or none now, and will change." `subject` null = clearing it.
 */
export function fourthPreview(input: {
  cls: number;
  group: string;
  total: number;
  subject: string | null;
  have: number;
}): string {
  const { cls, group, total, subject, have } = input;
  const who =
    total === 1
      ? `The one ${group} student in Class ${shortClass(cls)}`
      : `All ${n(total)} ${group} students in Class ${shortClass(cls)}`;
  if (total === 0) return `Class ${shortClass(cls)} has no ${group} students this session.`;
  if (subject === null)
    return `${who} will have no 4th subject.${have === total ? ' That’s already the case.' : ''}`;
  const change = total - have;
  if (total === 1)
    return `${who} gets ${subject}.${change === 0 ? ' That’s already the case.' : ''}`;
  if (change === 0) return `${who} get ${subject}. They all have it already.`;
  return `${who} get ${subject}. ${n(change)} of them have another subject or none now, and will change.`;
}

/** "Set for 48 students" once a subject is picked. */
export const setLabel = (total: number, picked: boolean) =>
  picked ? `Set for ${students(total)}` : 'Set 4th subject';

/** "Class Nine Humanities has no optional subjects in 2026. Add them under Subjects first." */
export const noSubjectsText = (cls: number, group: string, year: number) =>
  `Class ${shortClass(cls)} ${group} has no optional subjects in ${year}. Add them under Subjects first.`;
