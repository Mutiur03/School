/** Pure helpers for the Staff List (dashboard/src/pages/Admin/StaffList.tsx). */
import type { StaffInput, StaffRow } from '@/lib/api';

export interface StaffFormValues {
  name: string;
  email: string;
  phone: string;
  designation: string;
  address: string;
}

export const staffDefaults = (s?: StaffRow | null): StaffFormValues => ({
  name: s?.name ?? '',
  email: s?.email ?? '',
  phone: s?.phone ?? '',
  designation: s?.designation ?? '',
  address: s?.address ?? '',
});

/** Total / Designations / With photo strip. */
export function staffStats(rows: readonly StaffRow[]) {
  const designations = new Set(rows.map((r) => r.designation).filter(Boolean));
  return {
    total: rows.length,
    designations: designations.size,
    withPhoto: rows.filter((r) => r.image).length,
  };
}

export function staffDesignations(rows: readonly StaffRow[]): string[] {
  return [...new Set(rows.map((r) => r.designation ?? '').filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
}

/** Filter value for staff with no designation. */
export const NO_DESIGNATION = 'Not set';

export function filterStaff(
  rows: readonly StaffRow[],
  f: { search: string; designation?: string; designations?: readonly string[] },
): StaffRow[] {
  const q = f.search.trim().toLowerCase();
  const wanted = [...(f.designations ?? []), ...(f.designation ? [f.designation] : [])];
  return rows
    .filter((r) => {
      if (wanted.length && !wanted.includes(r.designation ?? NO_DESIGNATION)) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.phone.includes(q) ||
        (r.email ?? '').toLowerCase().includes(q) ||
        (r.address ?? '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Map zod issues (path[0]) to the first message per field. */
export function issuesToErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): Partial<Record<keyof StaffFormValues, string>> {
  const out: Partial<Record<keyof StaffFormValues, string>> = {};
  for (const i of issues) {
    const k = i.path[0];
    if (typeof k === 'string' && !(k in out)) out[k as keyof StaffFormValues] = i.message;
  }
  return out;
}

/** The parsed schema output, typed for the API (optional fields null when blank). */
export const toStaffInput = (d: {
  name: string;
  email: string | null;
  phone: string;
  designation: string | null;
  address: string | null;
}): StaffInput => ({
  name: d.name,
  email: d.email,
  phone: d.phone,
  designation: d.designation,
  address: d.address,
});

export const isImageFile = (type: string) => type.startsWith('image/');

// ---- staff page (mockup "Staff list") ---------------------------------------------------------

export { phoneLabel, telHref, mailHref, initials } from '@/features/teachers/model';

/** Group heading for staff with no designation (sorted last). */
export const NOT_SET_GROUP = 'Designation not set';

/** Designations offered in the form, before the ones the school already uses. */
export const STAFF_DESIGNATIONS = [
  'Office Assistant',
  'Accountant',
  'Computer Operator',
  'Librarian',
  'Lab Assistant',
  'Night Guard',
  'Cleaner',
  'Peon',
] as const;

export type StaffShow = 'all' | 'nophoto';
export const STAFF_SHOW_CHIPS: readonly { value: StaffShow; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'nophoto', label: 'No photo' },
];

export const staffText = (n: number) =>
  `${n.toLocaleString('en-US')} staff member${n === 1 ? '' : 's'}`;

export function staffShowCounts(rows: readonly StaffRow[]): Record<StaffShow, number> {
  return { all: rows.length, nophoto: rows.filter((r) => !r.image).length };
}

/** Designations in use with their counts, A to Z, then "Not set" when anyone has none. */
export function staffDesignationCounts(rows: readonly StaffRow[]) {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const d = r.designation?.trim() || NO_DESIGNATION;
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const named = [...counts.entries()]
    .filter(([d]) => d !== NO_DESIGNATION)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([value, count]) => ({ value, count }));
  const none = counts.get(NO_DESIGNATION);
  return none ? [...named, { value: NO_DESIGNATION, count: none }] : named;
}

/** Search (name, phone, email), designation filter and the Show chip; sorted by name. */
export function visibleStaff(
  rows: readonly StaffRow[],
  f: { search: string; designations: readonly string[]; show: StaffShow },
): StaffRow[] {
  const q = f.search.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  return rows
    .filter((r) => {
      if (f.show === 'nophoto' && r.image) return false;
      if (
        f.designations.length &&
        !f.designations.includes(r.designation?.trim() || NO_DESIGNATION)
      )
        return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.email ?? '').toLowerCase().includes(q) ||
        (digits.length > 0 && r.phone.replace(/\D/g, '').includes(digits))
      );
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export type StaffListItem =
  | { kind: 'header'; key: string; label: string; count: string }
  | { kind: 'row'; key: string; s: StaffRow };

/** The list grouped by designation (A to Z, "Designation not set" last), with sticky header rows. */
export function staffListItems(rows: readonly StaffRow[]) {
  const groups = new Map<string, StaffRow[]>();
  for (const r of rows) {
    const d = r.designation?.trim() || NOT_SET_GROUP;
    const g = groups.get(d);
    if (g) g.push(r);
    else groups.set(d, [r]);
  }
  const names = [...groups.keys()].sort((a, b) =>
    a === NOT_SET_GROUP ? 1 : b === NOT_SET_GROUP ? -1 : a.localeCompare(b),
  );
  const items: StaffListItem[] = [];
  const headerIndices: number[] = [];
  for (const d of names) {
    const g = groups.get(d)!;
    headerIndices.push(items.length);
    items.push({
      kind: 'header',
      key: `h:${d}`,
      label: d,
      count: g.length.toLocaleString('en-US'),
    });
    for (const s of g) items.push({ kind: 'row', key: `s:${s.id}`, s });
  }
  return { items, headerIndices };
}

/** "13 staff members · 8 designations", or "4 of 13 staff members" while narrowed. */
export function staffSubtitle(all: readonly StaffRow[], shown: number, narrowed: boolean): string {
  if (narrowed) return `${shown.toLocaleString('en-US')} of ${staffText(all.length)}`;
  const d = staffDesignations(all).length;
  return d
    ? `${staffText(all.length)} · ${d} designation${d === 1 ? '' : 's'}`
    : staffText(all.length);
}

export function staffNoMatch(query: string) {
  const q = query.trim();
  return {
    title: q ? `No staff match “${q}”` : 'No staff match these filters',
    text: q
      ? 'Search looks at name, phone and email.'
      : 'Try another designation or show all staff.',
  };
}

/** Phone, Email, Address; "Not added" when blank. */
export function staffFacts(s: StaffRow): { label: string; value: string; empty: boolean }[] {
  const f = (label: string, v: string | null | undefined) => ({
    label,
    value: v?.trim() || 'Not added',
    empty: !v?.trim(),
  });
  return [
    f('Phone', s.phone ? phoneLabelOf(s.phone) : null),
    f('Email', s.email),
    f('Address', s.address),
  ];
}

function phoneLabelOf(phone: string) {
  const d = phone.replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 5)}-${d.slice(5)}` : phone.trim();
}

/** Form designation chips: the usual ones, then any other the school already uses. */
export function designationChoices(rows: readonly StaffRow[]): string[] {
  const fixed = STAFF_DESIGNATIONS as readonly string[];
  const extra = staffDesignations(rows as StaffRow[]).filter((d) => !fixed.includes(d));
  return [...fixed, ...extra];
}
