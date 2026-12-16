/**
 * "Import teachers from Excel" (mockup "Teachers", Import boards): the template, reading the
 * sheet (Name, Designation, Phone, Email, Address), checking each row with the shared teacher
 * form rules, emails used twice in the file, and emails already used in the school. Problems
 * are worded per row and column, in plain words. Pure, so the node tests cover it.
 */
import { teacherFormSchema } from '@school/shared-schemas';
import type { TakenEmail, TeacherInput } from '@/lib/api';

export const TEACHER_TEMPLATE_COLUMNS = ['Name', 'Designation', 'Phone', 'Email', 'Address'];
export const TEACHER_TEMPLATE_ROWS = [
  [
    'Sabina Yasmin',
    'Assistant Teacher',
    '01715234567',
    'sabina.yasmin@gmail.com',
    'Kashipur, Kaliganj, Jhenaidah',
  ],
];
export const TEACHER_TEMPLATE_FILE = 'teacher_upload_template.xlsx';

export const TEACHER_IMPORT_GUIDE: readonly { col: string; text: string }[] = [
  { col: 'Name', text: 'Full name.' },
  { col: 'Designation', text: 'Like Assistant Teacher. Any wording works.' },
  { col: 'Phone', text: '11 digits starting with 01.' },
  { col: 'Email', text: 'Used to sign in. Not used by another teacher.' },
  { col: 'Address', text: 'Village, upazila, district.' },
];

export interface ImportProblem {
  /** Spreadsheet row (header is row 1), or null for the whole file. */
  row: number | null;
  col: string;
  text: string;
}

export interface ImportRow {
  row: number;
  input: TeacherInput;
}

type Field = keyof TeacherInput;
const FIELDS: readonly { key: Field; col: string }[] = [
  { key: 'name', col: 'Name' },
  { key: 'designation', col: 'Designation' },
  { key: 'phone', col: 'Phone' },
  { key: 'email', col: 'Email' },
  { key: 'address', col: 'Address' },
];

const norm = (s: unknown) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '');

/** Excel drops the leading 0 of a phone typed as a number: 1712345678 → 01712345678. */
export function fixPhone(v: string): string {
  const d = v.replace(/[\s-]/g, '');
  return /^1\d{9}$/.test(d) ? `0${d}` : d;
}

const digits = (v: string) => v.replace(/\D/g, '').length;

/** Plain words for a failed check of one cell. */
export function cellProblem(key: Field, value: string, message: string): string {
  if (!value.trim()) {
    if (key === 'name') return 'Empty. Every row needs a name.';
    if (key === 'email') return 'Empty. Each teacher signs in with their own email.';
    if (key === 'phone') return 'Empty. Every row needs a phone number.';
    if (key === 'designation') return 'Empty. Write a designation, like Assistant Teacher.';
    return 'Empty. Write the village, upazila and district.';
  }
  if (key === 'phone') {
    const n = digits(value);
    return n !== 11
      ? `Has ${n} ${n === 1 ? 'digit' : 'digits'}. Phone numbers need 11, starting with 01.`
      : 'Phone numbers need 11 digits, starting with 01.';
  }
  if (key === 'email') return `${value.trim()} is not an email address, like name@gmail.com.`;
  if (/at least 2/.test(message)) return 'Too short. Write at least 2 letters.';
  if (key === 'name') return 'Use letters only, as on their certificates.';
  if (key === 'designation') return 'Start with a letter, like Assistant Teacher.';
  return 'Use letters, numbers and commas only.';
}

/** Reads the sheet: rows to add, or the problems to fix. Empty rows are skipped. */
export function parseTeacherSheet(sheet: readonly (readonly unknown[])[]): {
  rows: ImportRow[];
  problems: ImportProblem[];
} {
  const header = (sheet[0] ?? []).map(norm);
  const at = new Map<Field, number>();
  for (const f of FIELDS) {
    const i = header.indexOf(norm(f.col));
    if (i >= 0) at.set(f.key, i);
  }
  const missing = FIELDS.filter((f) => !at.has(f.key)).map((f) => f.col);
  if (missing.length)
    return {
      rows: [],
      problems: [
        {
          row: null,
          col: '',
          text:
            missing.length === FIELDS.length
              ? 'This sheet has none of the template’s columns. Use the Excel template.'
              : `The sheet has no ${missing.join(', ')} ${missing.length === 1 ? 'column' : 'columns'}. Use the Excel template.`,
        },
      ],
    };

  const rows: ImportRow[] = [];
  const problems: ImportProblem[] = [];
  const emails: { row: number; email: string }[] = [];
  sheet.slice(1).forEach((cells, i) => {
    const row = i + 2;
    const raw = Object.fromEntries(
      FIELDS.map((f) => [f.key, String(cells[at.get(f.key)!] ?? '').trim()]),
    ) as Record<Field, string>;
    if (FIELDS.every((f) => !raw[f.key])) return;
    raw.phone = fixPhone(raw.phone);
    raw.email = raw.email.toLowerCase();
    if (raw.email) emails.push({ row, email: raw.email });
    const r = teacherFormSchema.safeParse(raw);
    if (r.success) {
      rows.push({ row, input: r.data });
      return;
    }
    const seen = new Set<Field>();
    for (const issue of r.error.issues) {
      const key = issue.path[0] as Field;
      if (seen.has(key)) continue;
      seen.add(key);
      const col = FIELDS.find((f) => f.key === key)?.col ?? '';
      problems.push({ row, col, text: cellProblem(key, raw[key], issue.message) });
    }
  });

  // The same email twice in the file (rows with other problems count too).
  const badEmail = new Set(problems.filter((p) => p.col === 'Email').map((p) => p.row));
  const first = new Map<string, number>();
  for (const { row, email: e } of emails) {
    if (badEmail.has(row)) continue;
    const prev = first.get(e);
    if (prev === undefined) first.set(e, row);
    else
      problems.push({
        row,
        col: 'Email',
        text: `${e} is also on row ${prev}. Each teacher needs their own email.`,
      });
  }
  if (!rows.length && !problems.length)
    problems.push({ row: null, col: '', text: 'The sheet has no teachers in it.' });
  return { rows, problems: problems.sort((a, b) => (a.row ?? 0) - (b.row ?? 0)) };
}

/** Problems for emails already taken: by a teacher of this school (or a removed one) or elsewhere. */
export function takenProblems(rows: readonly ImportRow[], taken: readonly TakenEmail[]) {
  const by = new Map(taken.map((t) => [t.email.toLowerCase(), t]));
  return rows.flatMap((r): ImportProblem[] => {
    const t = by.get(r.input.email.toLowerCase());
    if (!t) return [];
    return [
      {
        row: r.row,
        col: 'Email',
        text: !t.name
          ? `${r.input.email} is already used by another account. Use another email.`
          : t.removed
            ? `${r.input.email} still belongs to ${t.name}, a removed teacher. Use another email.`
            : `${r.input.email} is already ${t.name}’s sign-in email.`,
      },
    ];
  });
}

/** "3 rows need fixing" / "1 row needs fixing". */
export function rowsToFix(problems: readonly ImportProblem[]): string {
  const rows = new Set(problems.map((p) => p.row ?? 0)).size;
  return `${rows.toLocaleString('en-US')} ${rows === 1 ? 'row needs' : 'rows need'} fixing`;
}
