/**
 * Class picker model (phone sheet and tablet / laptop panel): recent classes on this device,
 * classes grouped by band with their sections, done marks for today and search. Pure for tests.
 */
import { classLabel } from '@school/shared-schemas';
import { CLASS_BANDS, classSectionLabel, shortClassLabel } from '@/features/school-classes/model';

export interface PickedClass {
  level: number;
  /** '' for a class without sections. */
  section: string;
}

export const RECENT_MAX = 3;
export const classKey = (level: number, section: string) => `${level}|${section}`;

type SectionsOf = (cls: number) => readonly string[];

const valid = (p: PickedClass, classes: readonly number[], sectionsOf: SectionsOf) =>
  classes.includes(p.level) && sectionsOf(p.level).includes(p.section);

/**
 * Recent classes stored on this device, newest first. Reads the list (`["8|A","6|B"]`) and the
 * older single class number ("8"), which opens that class's first section. Classes or sections
 * the school no longer has are dropped.
 */
export function parseRecent(
  raw: string | null | undefined,
  classes: readonly number[],
  sectionsOf: SectionsOf,
): PickedClass[] {
  if (raw == null || raw.trim() === '') return [];
  let keys: unknown;
  try {
    keys = JSON.parse(raw);
  } catch {
    return [];
  }
  if (typeof keys === 'number') {
    const first = sectionsOf(keys)[0];
    return classes.includes(keys) && first !== undefined ? [{ level: keys, section: first }] : [];
  }
  if (!Array.isArray(keys)) return [];
  const out: PickedClass[] = [];
  for (const k of keys) {
    if (typeof k !== 'string') continue;
    const i = k.indexOf('|');
    if (i < 1) continue;
    const p = { level: Number(k.slice(0, i)), section: k.slice(i + 1) };
    if (!Number.isInteger(p.level) || !valid(p, classes, sectionsOf)) continue;
    if (out.some((o) => o.level === p.level && o.section === p.section)) continue;
    out.push(p);
    if (out.length === RECENT_MAX) break;
  }
  return out;
}

/** Puts a class first in the recent list, without repeats, keeping at most RECENT_MAX. */
export const pushRecent = (list: readonly PickedClass[], p: PickedClass): PickedClass[] =>
  [p, ...list.filter((o) => o.level !== p.level || o.section !== p.section)].slice(0, RECENT_MAX);

export const serializeRecent = (list: readonly PickedClass[]) =>
  JSON.stringify(list.map((p) => classKey(p.level, p.section)));

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, '');

/** "9 sci", "nine science", "rose", "6b" all find their class or section. */
export function matchesClass(query: string, level: number, section: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    classSectionLabel(level, section).toLowerCase().includes(q) ||
    squash(shortClassLabel(level, section)).includes(squash(q))
  );
}

export interface PickerSection {
  section: string;
  /** Chip text: the section, or "Whole class" for a class without sections. */
  label: string;
  /** "Class Six A, done today" for screen readers. */
  a11y: string;
  done: boolean;
  on: boolean;
}

export type PickerItem =
  | { kind: 'band'; id: string; label: string }
  | {
      kind: 'class';
      level: number;
      name: string;
      /** "2 of 3 done", "All done", "Done", "Not yet". */
      progress: string;
      allDone: boolean;
      sections: PickerSection[];
    };

export function pickerItems({
  classes,
  sectionsOf,
  isDone,
  current,
  query = '',
}: {
  classes: readonly number[];
  sectionsOf: SectionsOf;
  isDone: (level: number, section: string) => boolean;
  current: PickedClass | null;
  query?: string;
}): PickerItem[] {
  const out: PickerItem[] = [];
  for (const band of CLASS_BANDS) {
    const rows: PickerItem[] = [];
    for (const c of classes) {
      if (!(band.classes as readonly number[]).includes(c)) continue;
      const secs = sectionsOf(c);
      const hit = secs.filter((s) => matchesClass(query, c, s));
      if (!hit.length) continue;
      const nDone = secs.filter((s) => isDone(c, s)).length;
      const allDone = nDone === secs.length;
      const whole = secs.length === 1 && secs[0] === '';
      rows.push({
        kind: 'class',
        level: c,
        name: classLabel(c),
        progress: whole
          ? allDone
            ? 'Done'
            : 'Not yet'
          : allDone
            ? 'All done'
            : `${nDone} of ${secs.length} done`,
        allDone,
        sections: hit.map((s) => {
          const done = isDone(c, s);
          return {
            section: s,
            label: s || 'Whole class',
            a11y: `${classSectionLabel(c, s)}, ${done ? 'done today' : 'not yet'}`,
            done,
            on: current !== null && current.level === c && current.section === s,
          };
        }),
      });
    }
    if (rows.length) out.push({ kind: 'band', id: band.id, label: band.label }, ...rows);
  }
  return out;
}

/** Classes whose attendance is taken today, out of all classes and sections. */
export function doneCount(
  classes: readonly number[],
  sectionsOf: SectionsOf,
  isDone: (level: number, section: string) => boolean,
) {
  let done = 0;
  let total = 0;
  for (const c of classes)
    for (const s of sectionsOf(c)) {
      total += 1;
      if (isDone(c, s)) done += 1;
    }
  return { done, total };
}

/** "7 of 30 done today". */
export function doneSummary(...args: Parameters<typeof doneCount>) {
  const { done, total } = doneCount(...args);
  return `${done} of ${total} done today`;
}

/**
 * The class the screen opens on: the last class picked on this device (Marks entry and the
 * running away check share it), in its most recent section here, else its first section.
 */
export function openingClass(
  recent: readonly PickedClass[],
  lastLevel: number | null,
  sectionsOf: SectionsOf,
): PickedClass | null {
  if (lastLevel === null) return recent[0] ?? null;
  const seen = recent.find((r) => r.level === lastLevel);
  if (seen) return seen;
  const first = sectionsOf(lastLevel)[0];
  return first === undefined ? null : { level: lastLevel, section: first };
}
