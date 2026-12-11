import * as XLSX from 'xlsx';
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

/** Login id: class-6 year (2 digits) + section number (2) + roll (2+), e.g. 260101. */
export const loginIdOf = (s: { year: number; class: number; section: string; roll: number }) => {
  const class6Year = s.year - (s.class - 6);
  let secValue = 1;
  if (s.section >= 'A' && s.section <= 'Z') secValue = s.section.charCodeAt(0) - 64;
  else if (!isNaN(Number(s.section))) secValue = Number(s.section);
  const sectionCode = String(secValue).padStart(2, '0');
  const rollCode = String(s.roll).padStart(2, '0');
  return BigInt(`${String(class6Year).slice(-2)}${sectionCode}${rollCode}`);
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
