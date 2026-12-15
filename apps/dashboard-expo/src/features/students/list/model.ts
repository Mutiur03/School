/**
 * Student list (mockup "Student list"): the pure parts, kept apart for tests. Filters and their
 * count, the count line, class/section chip labels, row tags and the grouped rows with their
 * sticky class headings.
 */
import { classLabel, hasGroups } from '@school/shared-schemas';
import type { StudentListMeta, StudentListParams, StudentRow } from '@/lib/api';
import { classSectionLabel } from '@/features/school-classes/model';
import { formatDate } from '@/features/student/format';

export type StatusFilter = 'all' | 'studying' | 'left';
export type SortChoice = 'class' | 'name' | 'roll';

export interface ListFilters {
  status: StatusFilter;
  stipendOnly: boolean;
  group: string | null;
  /** Subject ids joined with commas (one name can have several ids), or 'none' for "Not set". */
  fourth: string | null;
  sort: SortChoice;
}

export const NO_FILTERS: ListFilters = {
  status: 'all',
  stipendOnly: false,
  group: null,
  fourth: null,
  sort: 'class',
};

/** How many filter-sheet settings differ from the defaults (the badge on the filter button). */
export const filterCount = (f: ListFilters) =>
  (f.status !== 'all' ? 1 : 0) +
  (f.stipendOnly ? 1 : 0) +
  (f.group ? 1 : 0) +
  (f.fourth ? 1 : 0) +
  (f.sort !== 'class' ? 1 : 0);

/** Filters that narrow the list (sort only reorders it). */
export const narrowsList = (f: ListFilters) =>
  f.status !== 'all' || f.stipendOnly || !!f.group || !!f.fourth;

export const STATUS_OPTIONS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'studying', label: 'Studying' },
  { value: 'left', label: 'Left (TC)' },
];

export const SORT_OPTIONS: readonly { value: SortChoice; label: string }[] = [
  { value: 'class', label: 'Class, then roll' },
  { value: 'name', label: 'Name, A to Z' },
  { value: 'roll', label: 'Roll number' },
];

export const sortLabel = (s: SortChoice) => SORT_OPTIONS.find((o) => o.value === s)!.label;

/** "Nine" for Class Nine, "KG", "Play": the class chip label. */
export const shortClass = (cls: number) => classLabel(cls).replace(/^Class /, '');

/** "Nine A", "Play": the place a student sits, kept short for rows and table cells. */
export const shortPlace = (cls: number, section?: string | null) =>
  section && section !== 'ALL' ? `${shortClass(cls)} ${section}` : shortClass(cls);

/** Request params for the current view. */
export function listParams(input: {
  year: number;
  search: string;
  cls: number | null;
  section: string | null;
  filters: ListFilters;
}): StudentListParams {
  const { year, search, cls, section, filters: f } = input;
  return {
    year,
    search: search || undefined,
    levels: cls !== null ? [cls] : undefined,
    sections: cls !== null && section ? [section] : undefined,
    status: f.status === 'all' ? undefined : f.status,
    stipendOnly: f.stipendOnly || undefined,
    groups: f.group ? [f.group] : undefined,
    fourthSubjects: f.fourth ? f.fourth.split(',').filter(Boolean) : undefined,
    sort: f.sort,
    order: 'asc',
  };
}

const n = (x: number) => x.toLocaleString('en-US');
export const studentsWord = (x: number) => `${n(x)} ${x === 1 ? 'student' : 'students'}`;

/**
 * The count line. Untouched list: "1,076 students" + " · 214 on stipend"; one class (or
 * section): "52 students" + " in Class Nine A"; anything else: "28 of 1,076 students".
 */
export function countLine(input: {
  meta: Pick<StudentListMeta, 'total' | 'filtered' | 'stipendCount'> | undefined;
  narrowed: boolean;
  where: string | null;
}): { strong: string; rest: string } | null {
  const { meta, narrowed, where } = input;
  if (!meta) return null;
  if (!narrowed)
    return {
      strong: studentsWord(meta.total),
      rest: meta.stipendCount != null ? ` · ${n(meta.stipendCount)} on stipend` : '',
    };
  if (where) return { strong: studentsWord(meta.filtered), rest: ` in ${where}` };
  return { strong: `${n(meta.filtered)} of ${studentsWord(meta.total)}`, rest: '' };
}

/** Wide page subtitle: "Session 2026 · 1,076 students · 214 on stipend". */
export function subtitle(year: number, line: { strong: string; rest: string } | null) {
  return line ? `Session ${year} · ${line.strong}${line.rest}` : `Session ${year}`;
}

export type RowTag = { label: string; tone: 'left' | 'stipend' };

/** One tag per row: "Left · TC" wins over "Stipend". */
export const rowTag = (s: StudentRow): RowTag | null =>
  !s.available
    ? { label: 'Left · TC', tone: 'left' }
    : s.has_stipend
      ? { label: 'Stipend', tone: 'stipend' }
      : null;

/** The line under a name on phones: "Father: Abdul Karim · Science". */
export const rowSub = (s: StudentRow) =>
  `Father: ${s.father_name || '—'}${s.group ? ` · ${s.group}` : ''}`;

/** Group · 4th subject cell: "Science · Biology", "Science · not set" (warn) or "—". */
export function groupLine(
  s: StudentRow,
  subjectName: (id: number) => string | null,
): { text: string; tone: 'ok' | 'warn' | 'none' } {
  if (!s.group || !hasGroups(s.class)) return { text: '—', tone: 'none' };
  const fourth = s.fourth_subject_id ? subjectName(s.fourth_subject_id) : null;
  return fourth
    ? { text: `${s.group} · ${fourth}`, tone: 'ok' }
    : { text: `${s.group} · not set`, tone: 'warn' };
}

export type ListItem =
  | { kind: 'header'; key: string; label: string; count: string }
  | { kind: 'row'; key: string; row: StudentRow };

const groupKey = (s: Pick<StudentRow, 'class' | 'section'>) => `${s.class}|${s.section ?? ''}`;

/**
 * Rows with a heading before each class and section ("Class Nine A", "52 students") when the
 * list is grouped. `counts` are the matching students per class and section from the server, so
 * a heading shows the whole group's count even before every page has loaded.
 */
export function listItems(
  rows: readonly StudentRow[],
  grouped: boolean,
  counts: StudentListMeta['groupCounts'] = [],
): { items: ListItem[]; headerIndices: number[] } {
  const items: ListItem[] = [];
  const headerIndices: number[] = [];
  let last: string | null = null;
  const loaded = new Map<string, number>();
  for (const r of rows) loaded.set(groupKey(r), (loaded.get(groupKey(r)) ?? 0) + 1);
  for (const r of rows) {
    const k = groupKey(r);
    if (grouped && k !== last) {
      const count =
        counts.find((c) => c.class === r.class && c.section === (r.section ?? ''))?.count ??
        loaded.get(k) ??
        0;
      headerIndices.push(items.length);
      items.push({
        kind: 'header',
        key: `h-${k}`,
        label: classSectionLabel(r.class, r.section),
        count: studentsWord(count),
      });
      last = k;
    }
    items.push({ kind: 'row', key: `r-${r.enrollment_id ?? r.id}`, row: r });
  }
  return { items, headerIndices };
}

/** "Showing 60 of 1,076. More load as you scroll." / "That’s everyone" (only past 8 rows). */
export function listFoot(loaded: number, total: number) {
  if (loaded < total) return `Showing ${n(loaded)} of ${n(total)}. More load as you scroll.`;
  return loaded > 8 ? 'That’s everyone' : '';
}

/** "1–50 of 1,076 students" under the table. */
export function pageText(page: number, limit: number, total: number) {
  if (!total) return 'No students';
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  return `${n(from)}–${n(to)} of ${studentsWord(total)}`;
}

/** Session years offered: next year, this year and three before. */
export function sessionYears(thisYear: number) {
  return [thisYear + 1, thisYear, thisYear - 1, thisYear - 2, thisYear - 3].map((y) => ({
    year: y,
    hint: y === thisYear ? 'This year' : y === thisYear + 1 ? 'Next year' : '',
  }));
}

/** Students per class and per section this session, from the server's class counts. */
export function classTotals(counts: StudentListMeta['classCounts']) {
  const byClass = new Map<number, number>();
  const bySection = new Map<string, number>();
  for (const c of counts) {
    byClass.set(c.class, (byClass.get(c.class) ?? 0) + c.count);
    bySection.set(`${c.class}|${c.section}`, c.count);
  }
  const all = [...byClass.values()].reduce((a, b) => a + b, 0);
  return {
    all,
    ofClass: (cls: number) => byClass.get(cls) ?? 0,
    ofSection: (cls: number, section: string) => bySection.get(`${cls}|${section}`) ?? 0,
  };
}

/** Facts in the student details, in mockup order. */
export function studentFacts(
  s: StudentRow,
  subjectName: (id: number) => string | null,
): { label: string; value: string }[] {
  const facts = [
    { label: 'Login ID', value: s.login_id || '—' },
    { label: 'Date of birth', value: s.dob ? formatDate(s.dob) : '—' },
    { label: 'Father', value: s.father_name || '—' },
    { label: 'Father’s phone', value: s.father_phone || 'Not given' },
    { label: 'Mother', value: s.mother_name || '—' },
    { label: 'Mother’s phone', value: s.mother_phone || 'Not given' },
    { label: 'Religion', value: s.religion || '—' },
  ];
  if (hasGroups(s.class)) {
    facts.push({ label: 'Group', value: s.group || 'Not set' });
    facts.push({
      label: '4th subject',
      value: (s.fourth_subject_id && subjectName(s.fourth_subject_id)) || 'Not set',
    });
  }
  facts.push({
    label: 'Address',
    value: [s.village, s.post_office, s.upazila, s.district].filter(Boolean).join(', ') || '—',
  });
  facts.push({ label: 'Stipend', value: s.has_stipend ? 'Yes' : 'No' });
  facts.push({ label: 'Status', value: s.available ? 'Studying' : 'Left, TC given' });
  return facts;
}

/** Digits only, for a tel: link. */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export type DayTone = 'present' | 'absent' | 'ran';

/**
 * The month's marked days, newest first, as "Tue 15 Dec" with Present / Absent / Ran away.
 * Days without a mark are left out.
 */
export function recentDays(
  records: readonly { date: string; status: string }[],
): { key: string; day: string; label: string; tone: DayTone }[] {
  const out: { key: string; day: string; label: string; tone: DayTone }[] = [];
  for (const r of [...records].sort((a, b) => (a.date < b.date ? 1 : -1))) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(r.date);
    if (!m) continue;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const tone: DayTone | null =
      r.status === 'present'
        ? 'present'
        : r.status === 'absent'
          ? 'absent'
          : r.status === 'run-awayed'
            ? 'ran'
            : null;
    if (!tone) continue;
    out.push({
      key: r.date,
      day: `${WD[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`,
      label: tone === 'present' ? 'Present' : tone === 'absent' ? 'Absent' : 'Ran away',
      tone,
    });
  }
  return out;
}
