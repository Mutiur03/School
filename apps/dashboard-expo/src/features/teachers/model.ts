/**
 * The teacher list's rules and wording (mockup "Teachers"): who leads which class this year
 * (from the class teacher posts), the chips (All, Class teachers, Not class teacher, No
 * signature), search by name, email or phone, the designation filter, the three sorts with
 * designation groups, the count line, the row text and the details facts. Pure, so the node
 * tests cover them.
 */
import type { Level, TeacherRow } from '@/lib/api';
import { shortPlace } from '@/features/students/list/model';
import { TEACHER_DESIGNATIONS } from './form';

const n = (x: number) => x.toLocaleString('en-US');
export const teachersText = (x: number) => `${n(x)} ${x === 1 ? 'teacher' : 'teachers'}`;
const classTeachersText = (x: number) => `${n(x)} ${x === 1 ? 'class teacher' : 'class teachers'}`;

// ---- names ----------------------------------------------------------------------------------

const TITLE = /^(md|mst|mrs?|dr)\.?\s+/i;

/** "Md. Rafiqul Islam" → "Rafiqul Islam": the name without a leading title, for sorting. */
export const bareName = (name: string) => name.trim().replace(TITLE, '');

/** First letter of the first and last word, without "Md.": "Rafiqul Islam" → "RI". */
export function initials(name: string): string {
  const words = bareName(name).split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const first = words[0]!.charAt(0);
  const last = words.length > 1 ? words[words.length - 1]!.charAt(0) : '';
  return (first + last).toUpperCase();
}

// ---- designations ---------------------------------------------------------------------------

/** Headmaster first, then the fixed designations in order, then any other A to Z. */
export function designationRank(d: string | null): number {
  const k = TEACHER_DESIGNATIONS.indexOf((d ?? '') as (typeof TEACHER_DESIGNATIONS)[number]);
  return k < 0 ? TEACHER_DESIGNATIONS.length : k;
}

export function compareDesignation(a: string | null, b: string | null): number {
  return designationRank(a) - designationRank(b) || (a ?? '').localeCompare(b ?? '');
}

/** The label of a teacher's designation (rows with none are grouped as "No designation"). */
export const designationLabel = (d: string | null) => d?.trim() || 'No designation';

// ---- class teacher posts --------------------------------------------------------------------

export interface ClassPost {
  levelId: number;
  cls: number;
  section: string;
  year: number;
  /** "Ten A", "Play". */
  label: string;
}

/** Class teacher posts of `year` by teacher id, lowest class first. */
export function postsByTeacher(levels: readonly Level[], year: number): Map<number, ClassPost[]> {
  const map = new Map<number, ClassPost[]>();
  for (const l of levels) {
    if (l.year !== year || l.teacher_id === null) continue;
    const post: ClassPost = {
      levelId: l.id,
      cls: l.class_name,
      section: l.section,
      year: l.year,
      label: shortPlace(l.class_name, l.section),
    };
    map.set(l.teacher_id, [...(map.get(l.teacher_id) ?? []), post]);
  }
  for (const list of map.values())
    list.sort((a, b) => a.cls - b.cls || a.section.localeCompare(b.section));
  return map;
}

export interface TeacherItem {
  t: TeacherRow;
  posts: ClassPost[];
  /** "Ten A" or "Ten A, Nine B"; null when not a class teacher this year. */
  place: string | null;
  hasSignature: boolean;
}

export function teacherItems(
  rows: readonly TeacherRow[],
  levels: readonly Level[],
  year: number,
): TeacherItem[] {
  const posts = postsByTeacher(levels, year);
  return rows.map((t) => {
    const p = posts.get(t.id) ?? [];
    return {
      t,
      posts: p,
      place: p.length ? p.map((x) => x.label).join(', ') : null,
      hasSignature: !!t.signature,
    };
  });
}

// ---- chips, filters, search, sort -----------------------------------------------------------

export type TeacherShow = 'all' | 'class' | 'notclass' | 'nosig';
export type TeacherSort = 'des' | 'name' | 'new';
export interface TeacherFilters {
  des: string | null;
  sort: TeacherSort;
}
export const NO_TEACHER_FILTERS: TeacherFilters = { des: null, sort: 'des' };

/** Filters that differ from the default (the badge on the filter button). */
export const teacherFilterCount = (f: TeacherFilters) =>
  (f.des ? 1 : 0) + (f.sort !== 'des' ? 1 : 0);

export const SORTS: readonly { value: TeacherSort; label: string; hint?: string; short: string }[] =
  [
    { value: 'des', label: 'Designation', hint: 'Headmaster first', short: 'Designation' },
    { value: 'name', label: 'Name A to Z', short: 'Name' },
    { value: 'new', label: 'Newest added', short: 'Newest' },
  ];

const showTest: Record<TeacherShow, (i: TeacherItem) => boolean> = {
  all: () => true,
  class: (i) => i.posts.length > 0,
  notclass: (i) => i.posts.length === 0,
  nosig: (i) => !i.hasSignature,
};

export const SHOW_CHIPS: readonly { value: TeacherShow; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'class', label: 'Class teachers' },
  { value: 'notclass', label: 'Not class teacher' },
  { value: 'nosig', label: 'No signature' },
];

export function showCounts(items: readonly TeacherItem[]) {
  const c = (f: (i: TeacherItem) => boolean) => items.filter(f).length;
  return {
    all: items.length,
    class: c(showTest.class),
    notclass: c(showTest.notclass),
    nosig: c(showTest.nosig),
    /** Class teachers without a signature: their marksheets print without one. */
    classNoSig: c((i) => i.posts.length > 0 && !i.hasSignature),
  };
}

/** The designations of these teachers, Headmaster first, with how many have each. */
export function designationCounts(items: readonly TeacherItem[]) {
  const m = new Map<string, number>();
  for (const i of items) {
    const d = designationLabel(i.t.designation);
    m.set(d, (m.get(d) ?? 0) + 1);
  }
  return [...m.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => compareDesignation(a.value, b.value));
}

const digitsOf = (s: string) => s.replace(/\D/g, '');

/** Name or email; the phone too once the search has 4 digits. */
export function matchesQuery(t: TeacherRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (t.name.toLowerCase().includes(q) || t.email.toLowerCase().includes(q)) return true;
  const d = digitsOf(q);
  return d.length >= 4 && digitsOf(t.phone).includes(d);
}

const addedTime = (t: TeacherRow) => (t.created_at ? Date.parse(t.created_at) || 0 : 0);

export function visibleTeachers(
  items: readonly TeacherItem[],
  o: { show: TeacherShow; filters: TeacherFilters; query: string },
): TeacherItem[] {
  const list = items.filter(
    (i) =>
      showTest[o.show](i) &&
      (!o.filters.des || designationLabel(i.t.designation) === o.filters.des) &&
      matchesQuery(i.t, o.query),
  );
  const byName = (a: TeacherItem, b: TeacherItem) =>
    bareName(a.t.name).localeCompare(bareName(b.t.name));
  if (o.filters.sort === 'name') return list.sort(byName);
  if (o.filters.sort === 'new')
    return list.sort((a, b) => addedTime(b.t) - addedTime(a.t) || b.t.id - a.t.id);
  return list.sort(
    (a, b) =>
      compareDesignation(designationLabel(a.t.designation), designationLabel(b.t.designation)) ||
      a.t.id - b.t.id,
  );
}

export type TeacherListItem =
  | { kind: 'header'; key: string; label: string; count: string }
  | { kind: 'row'; key: string; item: TeacherItem };

/** Rows with a sticky designation heading before each group (designation sort only). */
export function teacherListItems(list: readonly TeacherItem[], grouped: boolean) {
  const items: TeacherListItem[] = [];
  const headerIndices: number[] = [];
  const counts = new Map<string, number>();
  for (const i of list) {
    const d = designationLabel(i.t.designation);
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  let last: string | null = null;
  for (const i of list) {
    const d = designationLabel(i.t.designation);
    if (grouped && d !== last) {
      headerIndices.push(items.length);
      items.push({ kind: 'header', key: `h-${d}`, label: d, count: n(counts.get(d) ?? 0) });
      last = d;
    }
    items.push({ kind: 'row', key: `t-${i.t.id}`, item: i });
  }
  return { items, headerIndices };
}

// ---- text -----------------------------------------------------------------------------------

/** "Class teacher · Ten A · 01712-345678" (+ " · Senior Teacher" when not grouped). */
export function rowSub(i: TeacherItem, grouped: boolean): string {
  return [
    i.place ? `Class teacher · ${i.place}` : null,
    i.t.phone ? phoneLabel(i.t.phone) : null,
    grouped ? null : designationLabel(i.t.designation),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Card row (tablets): "Class teacher · Ten A" or "Not class teacher" (+ designation when not grouped). */
export const cardSub = (i: TeacherItem, grouped = true) =>
  (i.place ? `Class teacher · ${i.place}` : 'Not class teacher') +
  (grouped ? '' : ` · ${designationLabel(i.t.designation)}`);

export function rowAria(i: TeacherItem): string {
  return [
    i.t.name,
    designationLabel(i.t.designation),
    i.place ? `class teacher of ${i.place}` : null,
    i.hasSignature ? null : 'no signature',
  ]
    .filter(Boolean)
    .join(', ');
}

/** Bold part and the rest of the count line under the chips. */
export function countLine(o: {
  shown: number;
  query: string;
  narrowed: boolean;
  classTeachers: number;
  year: number;
}): { strong: string; rest: string } {
  const strong = teachersText(o.shown);
  if (o.query.trim()) return { strong, rest: ` match “${o.query.trim()}”` };
  if (!o.narrowed) return { strong, rest: ` · ${classTeachersText(o.classTeachers)} in ${o.year}` };
  return { strong, rest: '' };
}

/** "24 teachers · 18 class teachers in 2026" under the wide title. */
export const wideSubtitle = (total: number, classTeachers: number, year: number) =>
  `${teachersText(total)} · ${classTeachersText(classTeachers)} in ${year}`;

export const listFoot = (shown: number, narrowed: boolean) =>
  `${teachersText(shown)} ${narrowed ? 'shown' : 'in all'}. Removed teachers are not listed.`;

/** "3 class teachers have no signature. Their marksheets print without one." */
export function attentionText(count: number, wide = false): string {
  const who = `${classTeachersText(count)} ${count === 1 ? 'has' : 'have'} no signature`;
  if (wide) return who;
  return `${who}. Their marksheets print without one.`;
}

const SHOW_ONLY: Record<TeacherShow, string> = {
  all: 'all teachers',
  class: 'class teachers',
  notclass: 'teachers who are not class teachers',
  nosig: 'teachers with no signature',
};

export function noMatchText(o: { query: string; show: TeacherShow; des: string | null }) {
  const narrowed = o.show !== 'all' || !!o.des;
  const what = o.show !== 'all' ? SHOW_ONLY[o.show] : o.des ? `${o.des} teachers` : SHOW_ONLY.all;
  return {
    title: o.query.trim() ? `No teacher matches “${o.query.trim()}”` : 'No teachers here',
    text: narrowed
      ? `You are looking at ${what} only. Search all teachers, or check the spelling.`
      : 'Check the spelling, or search by phone or email.',
    narrowed,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Mar 2009" from the added time; null when unknown. */
export function addedLabel(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Facts in the teacher sheet, panel and dialog. */
export function teacherFacts(i: TeacherItem, year: number) {
  return [
    { label: 'Phone', value: i.t.phone ? phoneLabel(i.t.phone) : 'Not given' },
    { label: 'Email', value: i.t.email || 'Not given' },
    { label: 'Class teacher', value: i.place ? `${i.place}, ${year}` : 'Not this year' },
    { label: 'Address', value: i.t.address || 'Not given' },
    { label: 'Added', value: addedLabel(i.t.created_at) ?? 'Not known' },
  ];
}

/** The line under the signature box. */
export function signatureNote(i: TeacherItem): string {
  if (i.hasSignature)
    return i.place
      ? `Printed on ${i.place} marksheets.`
      : 'Printed on marksheets once they are a class teacher.';
  return i.place
    ? `${i.place} marksheets print without a signature until one is added.`
    : 'Add one before they become a class teacher.';
}

/** "01712-345678" as the mockup writes numbers; anything not 11 digits stays as typed. */
export function phoneLabel(phone: string): string {
  const d = digitsOf(phone);
  return d.length === 11 ? `${d.slice(0, 5)}-${d.slice(5)}` : phone.trim();
}

export const telHref = (phone: string) => `tel:${digitsOf(phone)}`;
export const mailHref = (email: string) => `mailto:${email.trim()}`;

// ---- class pick -----------------------------------------------------------------------------

export interface ClassChoice {
  cls: number;
  section: string;
  label: string;
  /** The current class teacher, if any. */
  teacher: { id: number; name: string } | null;
  levelId: number | null;
}

/** Every class and section of the school, in groups ("Play to Five", "Six to Ten", …). */
export function classChoices(
  classes: readonly number[],
  sectionsOf: (cls: number) => string[],
  levels: readonly Level[],
  year: number,
  names: ReadonlyMap<number, string>,
): { label: string; choices: ClassChoice[] }[] {
  const at = (cls: number, section: string) =>
    levels.find((l) => l.year === year && l.class_name === cls && l.section === section) ?? null;
  const band = (c: number) => (c <= 5 ? 0 : c <= 10 ? 1 : 2);
  const groups: { label: string; choices: ClassChoice[] }[] = [];
  let current = -1;
  let members: number[] = [];
  const flush = () => {
    if (!members.length) return;
    const first = shortPlace(members[0]!, null);
    const last = shortPlace(members[members.length - 1]!, null);
    const label = members.length === 1 ? first : `${first} to ${last}`;
    groups.push({
      label,
      choices: members.flatMap((cls) => {
        const secs = sectionsOf(cls);
        return (secs.length ? secs : ['']).map((section) => {
          const l = at(cls, section);
          const id = l?.teacher_id ?? null;
          return {
            cls,
            section,
            label: shortPlace(cls, section),
            levelId: l?.id ?? null,
            teacher:
              l && id !== null
                ? { id, name: names.get(id) ?? (l.teacher_available ? l.teacher_name : '') }
                : null,
          };
        });
      }),
    });
    members = [];
  };
  for (const c of classes) {
    if (band(c) !== current) {
      flush();
      current = band(c);
    }
    members.push(c);
  }
  flush();
  // A removed teacher still on a post reads as no class teacher.
  for (const g of groups)
    for (const ch of g.choices) if (ch.teacher && !ch.teacher.name) ch.teacher = null;
  return groups;
}

/** The line under the class list once a class is picked. */
export function takeOverText(choice: ClassChoice, name: string): string {
  return choice.teacher
    ? `${choice.teacher.name} stops being class teacher of ${choice.label}. ${name} takes over.`
    : `${choice.label} has no class teacher now. ${name} becomes its class teacher.`;
}
