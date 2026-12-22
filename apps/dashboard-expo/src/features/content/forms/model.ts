/** Pure helpers of the admission and registration lists (kept free of React for the tests). */
import { classFromLabel, classLabel } from '@school/shared-schemas';
import { plural } from '@/features/admin/errors';
import { formatDay } from '@/features/holidays/model';

export type StatusFilter = 'all' | 'approved' | 'pending';

/** What the server's `status` filter takes: nothing ticked = every form. */
export const statusParam = <T extends string>(s: StatusFilter): T[] =>
  s === 'all' ? [] : [s as unknown as T];

const pad = (n: number) => String(n).padStart(2, '0');

/** "20 Dec", or "20 Dec 2025" for another year, in local time; '–' when there is no date. */
export function savedDay(iso: string | null | undefined, now = new Date()): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '–';
  const text = formatDay(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  return d.getFullYear() === now.getFullYear() ? text.replace(/ \d{4}$/, '') : text;
}

/** "20 Dec, 09:30". */
export function savedTime(iso: string | null | undefined, now = new Date()): string {
  const day = savedDay(iso, now);
  if (day === '–') return day;
  const d = new Date(iso!);
  return `${day}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The class as the school reads it: "Six", "৬" and "6" all show as "Class Six". */
export function classText(raw: string | null | undefined): string {
  const text = raw?.trim() ?? '';
  const cls = classFromLabel(text);
  return cls === null ? text : classLabel(cls);
}

export interface Counts {
  approved: number;
  pending: number;
}

/**
 * The line under the title. The server's counts follow the search and the class or section, so a
 * narrowed list says how many match instead of a total for the year.
 */
export function listSummary(
  counts: Counts,
  narrowed: boolean,
  noun: string,
  /** The year's own words: "214 forms for 2027", "136 registered for SSC 2029". */
  total: (n: number) => string,
): string {
  const n = counts.approved + counts.pending;
  const waiting = !counts.pending
    ? ''
    : counts.pending === 1
      ? ' 1 is not confirmed yet.'
      : ` ${counts.pending.toLocaleString()} are not confirmed yet.`;
  return `${narrowed ? `${plural(n, noun)} found` : total(n)}.${n ? waiting : ''}`;
}

/** "1 to 50 of 214". */
export const rangeText = (page: number, limit: number, total: number) =>
  total === 0
    ? '0 of 0'
    : `${((page - 1) * limit + 1).toLocaleString()} to ${Math.min(page * limit, total).toLocaleString()} of ${total.toLocaleString()}`;

/** The parent to call about a form: "Rehana Begum, mother: 01811000004". */
export function contactLine(f: Record<string, string>): string | null {
  for (const who of ['mother', 'father'] as const) {
    const phone = f[`${who}_phone`];
    if (!phone) continue;
    const name = f[`${who}_name_en`] || f[`${who}_name_bn`];
    return name
      ? `${name}, ${who}: ${phone}`
      : `${who === 'mother' ? 'Mother' : 'Father'}: ${phone}`;
  }
  return null;
}
