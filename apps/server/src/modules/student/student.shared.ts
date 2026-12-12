import * as XLSX from 'xlsx';
import type { SchoolClass } from '@school/shared-schemas';
import EmailService from '@/utils/email.service.js';
import { env } from '@/config/env.js';

/** Strips the password hash and makes `login_id` (BigInt) a string. */
export const sanitizeStudent = <T extends { password?: unknown; login_id?: unknown }>(
  student: T,
) => {
  const { password: _password, ...rest } = student;
  return { ...rest, login_id: rest.login_id?.toString() } as Omit<T, 'password' | 'login_id'> & {
    login_id: string;
  };
};

/** One roster row: enrollment fields + student fields; `id` is the student id. */
export const toRosterRow = <E extends { id: number }, S extends { id: number }>(
  student: S,
  enrollment: E,
) => ({
  ...enrollment,
  ...sanitizeStudent(student as S & { password?: unknown; login_id?: unknown }),
  id: student.id,
  enrollment_id: enrollment.id,
});

type Slot = { year: number; class: number; section: string; roll: number };

/**
 * Login id: year the student was in the school's first class (2 digits) + section number (2) +
 * roll (2+), e.g. 260101. The section number is the section's place in its class's list
 * (1 = first; 1 for a class without sections). With classes 6-10 and sections A/B this is the
 * old "class-6 year + A=01/B=02" id.
 */
export const loginIdOf = (s: Slot, classes: readonly SchoolClass[]) => {
  const entry = classes.length ? Math.min(...classes.map((c) => c.class)) : 6;
  const entryYear = s.year - (s.class - entry);
  const sections = classes.find((c) => c.class === s.class)?.sections ?? [];
  const index = sections.findIndex((x) => x.toUpperCase() === s.section.trim().toUpperCase());
  const secValue = index >= 0 ? index + 1 : 1;
  const sectionCode = String(secValue).padStart(2, '0');
  const rollCode = String(s.roll).padStart(2, '0');
  return BigInt(`${String(entryYear).slice(-2)}${sectionCode}${rollCode}`);
};

/** Batch = the year the student leaves the school's last class (SSC year for a 6-10 school). */
export const batchOf = (s: { year: number; class: number }, classes: readonly SchoolClass[]) => {
  const final = classes.length ? Math.max(...classes.map((c) => c.class)) : 10;
  return s.year + (final - s.class) + 1;
};

/** `.xlsx` bytes; with no rows the sheet still carries `emptyHeaders`. */
export const xlsxBuffer = (
  rows: Record<string, unknown>[],
  sheetName: string,
  emptyHeaders: string[] = [],
) => {
  const sheet = rows.length
    ? XLSX.utils.json_to_sheet(rows)
    : XLSX.utils.aoa_to_sheet([emptyHeaders]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  return XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
};

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Fire-and-forget copy of a credentials sheet to the headmaster (failures only logged). */
export const emailCredentials = (
  subject: string,
  body: string,
  filename: string,
  content: Buffer,
) =>
  EmailService.sendEmailWithAttachment({
    from: env.FROM_EMAIL,
    to: 'mutiur5bb@gmail.com',
    subject,
    body,
    attachment: { filename, content },
  }).catch((err) => console.error('Failed to send headmaster email:', err));
