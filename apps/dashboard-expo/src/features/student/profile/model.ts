/** Pure helpers of the student's My profile. No React here, so they can be unit tested. */
import type { StudentProfile } from '@/lib/api';
import { longDate } from '../format';

/** The details the school office recorded; null = not added. */
export function detailRows(p: StudentProfile): [string, string | null][] {
  const address = [p.village, p.post_office, p.upazila, p.district].filter(Boolean).join(', ');
  return [
    ['Date of birth', p.dob ? longDate(p.dob) || null : null],
    ['Religion', p.religion],
    ['Father', p.father_name],
    ['Mother', p.mother_name],
    ['Father’s phone', p.father_phone],
    ['Mother’s phone', p.mother_phone],
    ['Address', address || null],
  ];
}

export interface PasswordForm {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

/** The server's own rule for a student's password (studentChangePasswordSchema). */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 100;
export const longEnough = (pw: string) => pw.length >= PASSWORD_MIN;

export const passwordReady = (f: PasswordForm) =>
  !!f.currentPassword &&
  longEnough(f.newPassword) &&
  f.newPassword.length <= PASSWORD_MAX &&
  f.newPassword === f.confirmPassword;

export const passwordChanged = (devices: number | undefined) =>
  devices === 1 ? 'Password changed.' : 'Password changed. Other devices are still signed in.';
