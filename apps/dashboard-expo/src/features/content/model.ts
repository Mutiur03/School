/** Pure helpers shared by the batch-6 content screens (site PDFs, admissions, registrations,
 * certificates, gallery). Kept free of React so they are unit-tested. */
import { classFromLabel, classLabel, defaultClassName } from '@school/shared-schemas';
import type { AdmissionResultRow, CertificateList, GalleryGroup, SyllabusRow } from '@/lib/api';
import { formatDay } from '@/features/holidays/model';

/** "15 Apr 2026" for an ISO timestamp or YYYY-MM-DD; '—' when empty. */
export const dayOf = (iso: string | null | undefined) => (iso ? formatDay(iso.slice(0, 10)) : '—');

/** "15 Apr 2026, 14:30" (local time) for an ISO timestamp; '—' when empty or invalid. */
export function dateTimeOf(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return dayOf(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dayOf(iso.slice(0, 10))}, ${hh}:${mm}`;
}

/** Step through a viewer list and wrap at both ends (web viewer). */
export const wrapIndex = (index: number, delta: number, length: number) =>
  length === 0 ? 0 : (((index + delta) % length) + length) % length;

/** Last path segment of a stored key / URL, without the upload timestamp prefix. */
export function fileNameOf(key: string): string {
  const last = decodeURIComponent(key.split('?')[0]!.split('/').pop() ?? '');
  return last.replace(/^\d{10,}[-_]/, '') || 'file.pdf';
}

/** One row per school class for `year` (uploaded or not), as on the web table. */
export function syllabusTable(
  rows: readonly SyllabusRow[],
  year: number,
  classes: readonly number[],
) {
  return classes.map((cls) => ({
    cls,
    row: rows.find((r) => r.class === cls && r.year === year) ?? null,
  }));
}

/**
 * Table rows for `year`: every file of a class (a class can have several), an empty row for
 * school classes with none, and rows for files of classes no longer in the list (web Syllabus.tsx).
 */
export function syllabusRows(
  rows: readonly SyllabusRow[],
  year: number,
  classes: readonly number[],
) {
  const ofYear = rows.filter((r) => r.year === year);
  const out: { key: string; cls: number; row: SyllabusRow | null }[] = [];
  for (const cls of classes) {
    const files = ofYear.filter((r) => r.class === cls);
    if (files.length === 0) out.push({ key: `c${cls}`, cls, row: null });
    for (const row of files) out.push({ key: `f${row.id}`, cls, row });
  }
  for (const row of ofYear.filter((r) => !classes.includes(r.class))) {
    out.push({ key: `f${row.id}`, cls: row.class, row });
  }
  return out;
}

export const syllabusSummary = (
  rows: readonly SyllabusRow[],
  year: number,
  classes: readonly number[],
) =>
  `${syllabusTable(rows, year, classes).filter((r) => r.row).length} of ${classes.length} classes uploaded for ${year}`;

/** Current year −1 … +1, plus any year that already has a file. */
export function syllabusYears(rows: readonly SyllabusRow[], current: number): number[] {
  const set = new Set([current - 1, current, current + 1, ...rows.map((r) => r.year)]);
  return [...set].filter((y) => y > 0).sort((a, b) => b - a);
}

/** `count` years counting down from `from` (the admission / registration year pickers). */
export const yearsFrom = (from: number, count = 6) =>
  Array.from({ length: count }, (_, i) => from - i);

/**
 * Registration year picker (useRegistrationSettingsYear on the web): the latest settings year and
 * five before it, plus any year already in use. `next` adds the year after, so next year's
 * settings can be created ahead of time.
 */
export function regYearOptions(
  base: number,
  extras: readonly (string | number | null | undefined)[] = [],
  next = false,
): number[] {
  const years = Array.from({ length: 6 }, (_, i) => base - i);
  if (next) years.push(base + 1);
  for (const v of extras) {
    const n = Number(v);
    if (v !== null && v !== undefined && v !== '' && Number.isInteger(n) && n > 0) years.push(n);
  }
  return [...new Set(years)].sort((a, b) => b - a);
}

export function certificateSummary(meta: CertificateList['meta'] | undefined, filtered: boolean) {
  if (!meta) return 'Loading…';
  const total = filtered ? `${meta.total} of ${meta.totalAll}` : `${meta.totalAll}`;
  return [
    `${total} certificate${meta.totalAll === 1 ? '' : 's'}`,
    meta.pendingCount ? `${meta.pendingCount} pending` : null,
    `${meta.editedCount} edited`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Testimonial exam: "SSC"/"JSC" as is, a class number as "Class Six" / "KG". */
export const examLabel = (e: string | undefined) =>
  !e ? '—' : /^-?\d{1,2}$/.test(e) ? classLabel(Number(e)) : e;

/** Fields a student edit should be reviewed for (the web's SENSITIVE set). */
export const SENSITIVE_FIELDS: ReadonlySet<string> = new Set([
  'gpa',
  'dob',
  'roll',
  'registration_no',
  'passing_year',
  'exam',
  'birth_reg_no',
]);

export const CERTIFICATE_FIELDS: readonly string[] = [
  'student_name_en',
  'student_name_bn',
  'father_name_en',
  'father_name_bn',
  'mother_name_en',
  'mother_name_bn',
  'address_district',
  'address_upazila',
  'address_post_office',
  'address_post_office_bn',
  'address_post_code',
  'address_village_road',
  'address_village_road_bn',
  'dob',
  'birth_reg_no',
  'gender',
  'mobile',
  'exam',
  'passing_year',
  'roll',
  'registration_no',
  'gpa',
];

/** "father_name_en" → "Father name (EN)". */
export function fieldLabel(key: string): string {
  const lang = key.match(/_(en|bn)$/);
  const base = (lang ? key.slice(0, -3) : key)
    .replace(/^address_/, '')
    .replace(/_/g, ' ')
    .replace(/\bdob\b/, 'date of birth')
    .replace(/\bgpa\b/, 'GPA')
    .replace(/\bno\b/, 'no.')
    .replace(/\breg\b/, 'registration')
    .replace(/\bid\b/, 'ID');
  const label = base.charAt(0).toUpperCase() + base.slice(1);
  return lang ? `${label} (${lang[1]!.toUpperCase()})` : label;
}

/**
 * Classes the school admits: the "Class list" labels (CSV, e.g. "Six, Seven" / "৬, ৭") resolved
 * with classFromLabel, kept to the school's classes and in its order. All school classes when
 * the list names none of them.
 */
/** Classes named in the stored `class_list` text ("Six, Seven"). */
export const namedClasses = (classList: string) =>
  new Set(
    classList
      .split(/[,،;\n]/)
      .map(classFromLabel)
      .filter((c): c is number => c !== null),
  );

/** Ticks one class on or off and writes the list back in school order ("Six, Seven"). */
export function toggleClassList(
  classList: string,
  schoolClasses: readonly number[],
  cls: number,
  on: boolean,
): string {
  const picked = namedClasses(classList);
  if (on) picked.add(cls);
  else picked.delete(cls);
  return schoolClasses
    .filter((c) => picked.has(c))
    .map((c) => defaultClassName(c))
    .join(', ');
}

export function admissionClasses(classList: string, schoolClasses: readonly number[]): number[] {
  const named = namedClasses(classList);
  const hit = schoolClasses.filter((c) => named.has(c));
  return hit.length ? hit : [...schoolClasses];
}

export function admissionResultSummary(
  rows: readonly AdmissionResultRow[],
  year: number,
  classes: readonly string[],
) {
  const forYear = rows.filter((r) => r.admission_year === year);
  const pdfs = forYear.reduce(
    (n, r) => n + [r.merit_list, r.waiting_list_1, r.waiting_list_2].filter(Boolean).length,
    0,
  );
  const published = classes.filter((c) => forYear.some((r) => r.class_name === c)).length;
  return `${published} of ${classes.length} classes published · ${pdfs} PDF${pdfs === 1 ? '' : 's'}`;
}

export function gallerySummary(
  groups: readonly GalleryGroup[],
  mode: 'approved' | 'pending' | 'rejected',
) {
  const photos = groups.reduce((n, g) => n + g.images.length, 0);
  const p = `${photos} photo${photos === 1 ? '' : 's'}`;
  if (mode === 'approved') {
    const ev = groups.filter((g) => g.kind === 'event').length;
    const cat = groups.length - ev;
    return `${p} · ${ev} event${ev === 1 ? '' : 's'} · ${cat} categor${cat === 1 ? 'y' : 'ies'}`;
  }
  return `${p} ${mode === 'pending' ? 'waiting for review' : 'rejected'} · ${groups.length} album${groups.length === 1 ? '' : 's'}`;
}

/** Toggle every id of `ids` on (if any is off) or off (if all are on). */
export function toggleAll(selected: ReadonlySet<number>, ids: readonly number[]): Set<number> {
  const next = new Set(selected);
  const allOn = ids.length > 0 && ids.every((id) => next.has(id));
  for (const id of ids) {
    if (allOn) next.delete(id);
    else next.add(id);
  }
  return next;
}

/** Keep only ids that still exist after a refetch. */
export function keepExisting(selected: ReadonlySet<number>, groups: readonly GalleryGroup[]) {
  const live = new Set(groups.flatMap((g) => g.images.map((i) => i.id)));
  return new Set([...selected].filter((id) => live.has(id)));
}

/** "admissions_export_2026-10-19.xlsx". */
export const datedName = (prefix: string, ext: string, today = new Date()) =>
  `${prefix}${today.toISOString().slice(0, 10)}.${ext}`;

/**
 * One row per uploaded record for `year`; admission classes with nothing yet still get an empty
 * row, and records of classes no longer listed are kept (after them).
 */
export function admissionResultRows(
  rows: readonly AdmissionResultRow[],
  year: number,
  classes: readonly string[],
) {
  const forYear = rows.filter((r) => r.admission_year === year);
  const extra = [...new Set(forYear.map((r) => r.class_name))].filter((c) => !classes.includes(c));
  return [...classes, ...extra].flatMap((cls) => {
    const forClass = forYear.filter((r) => r.class_name === cls);
    return forClass.length
      ? forClass.map((r) => ({ key: `r${r.id}`, cls, result: r as AdmissionResultRow | null }))
      : [{ key: `c${cls}`, cls, result: null }];
  });
}

export function resultYearOptions(
  rows: readonly AdmissionResultRow[],
  base: number,
  selected: number,
) {
  return [...new Set([base, base - 1, base - 2, selected, ...rows.map((r) => r.admission_year)])]
    .filter((y) => y > 0)
    .sort((a, b) => b - a);
}
