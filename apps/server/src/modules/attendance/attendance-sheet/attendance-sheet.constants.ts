/** Bump to force regen of all cached attendance sheets. */
export const ATTENDANCE_SHEET_DESIGN_VERSION = '29';

/**
 * A month is "ended" once Asia/Dhaka calendar has moved past it. Ended-month
 * sheets pin the class teacher (and design version) so a later reassignment
 * does not regenerate them — same idea as marksheets after result_date.
 */
export function isAttendanceMonthEnded(year: number, month: number): boolean {
  const nowBd = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Dhaka' }));
  const y = nowBd.getFullYear();
  const m = nowBd.getMonth() + 1;
  return year < y || (year === y && month < m);
}

/** Last day (1–31) of a 1–12 month. */
export const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate();

/** `[start, end]` ISO dates of a month; attendance.date is a YYYY-MM-DD string. */
export function monthRange(year: number, month: number): [string, string] {
  const mm = String(month).padStart(2, '0');
  return [`${year}-${mm}-01`, `${year}-${mm}-${String(daysInMonth(year, month)).padStart(2, '0')}`];
}

/** Fields of the RLS context a worker sets for tenant queries outside a request. */
export const workerRls = (schoolId: number) => ({
  schoolId,
  isSuperAdmin: false,
  inRlsTransaction: false,
});
