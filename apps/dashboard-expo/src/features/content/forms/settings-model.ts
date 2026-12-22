/** Pure helpers of the admission and registration settings (kept free of React for the tests). */
import type { AdmissionClassSetting, RegSettingsInput } from '@/lib/api';

/** The website reads these as comma lists; long dashes count as a hyphen there too. */
export const csv = (v: string | null | undefined): string[] =>
  (v ?? '')
    .replace(/[–—−]/g, '-')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const RANGE = /^(\d+)\s*-\s*(\d+)$/;

/** "1-120" → "1 to 120"; anything longer as it was typed. */
export function serialText(v: string | null | undefined): string {
  const parts = csv(v);
  const range = parts.length === 1 ? RANGE.exec(parts[0]!) : null;
  return range ? `${Number(range[1])} to ${Number(range[2])}` : parts.join(', ');
}

/** What a class still lacks: a student can't finish the form without a list and a serial. */
export type ClassGap = 'lists' | 'serials' | null;
export const classGap = (s: AdmissionClassSetting | undefined): ClassGap =>
  !csv(s?.list_type).length ? 'lists' : !csv(s?.serial_no).length ? 'serials' : null;

/** "120 IDs"; none = the student types their own. */
export function idsText(v: string | null | undefined): string {
  const n = csv(v).length;
  return n === 0 ? 'Any ID' : `${n.toLocaleString()} ID${n === 1 ? '' : 's'}`;
}

const and = (names: readonly string[]) =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** The warning over the admission settings, or null when every class is ready. */
export function admissionWarning(
  classes: readonly { name: string; gap: ClassGap }[],
  open: boolean,
): string | null {
  const lists = classes.filter((c) => c.gap === 'lists').map((c) => c.name);
  const serials = classes.filter((c) => c.gap === 'serials').map((c) => c.name);
  const total = lists.length + serials.length;
  if (!total) return null;
  const has = (names: string[], what: string) =>
    names.length ? `${and(names)} ${names.length === 1 ? 'has' : 'have'} no ${what}` : '';
  const parts = [has(lists, 'list'), has(serials, 'serial numbers')].filter(Boolean).join(', ');
  const who = total === 1 ? 'its' : 'their';
  return `${parts} yet, so ${who} students can’t finish the form.${
    open ? '' : ` Add ${total === 1 ? 'it' : 'them'} below before you open admission.`
  }`;
}

/**
 * The rolls a section's setting allows, read like the public form does: rolls and ranges separated
 * by commas ("01-39,41-51,53-57"). Null when a part is neither a roll nor a range from low to high.
 */
export function rollList(rolls: string): number[] | null {
  const out = new Set<number>();
  for (const part of csv(rolls)) {
    const range = RANGE.exec(part);
    if (range) {
      const [from, to] = [Number(range[1]), Number(range[2])];
      if (from > to) return null;
      for (let r = from; r <= to; r++) out.add(r);
    } else if (/^\d+$/.test(part)) out.add(Number(part));
    else return null;
  }
  return [...out];
}

/** Students the rolls cover: "01-45" → 45, "1-3,7" → 4; 0 when empty or not valid. */
export const rollCount = (rolls: string): number => rollList(rolls)?.length ?? 0;

/** The warning over the registration settings, or null when every section has rolls. */
export function rollsWarning(
  sections: readonly { section: string; rolls: string }[],
  open: boolean,
): string | null {
  const missing = sections.filter((s) => !s.rolls.trim());
  if (!missing.length) return null;
  const tail = open ? '' : ' Add them before you open registration.';
  if (missing.length === sections.length) {
    return `There are no rolls yet, so nobody can register.${tail}`;
  }
  const names = missing.map((s) => s.section);
  return names.length === 1
    ? `Section ${names[0]} has no rolls, so its students can’t register.${tail}`
    : `Sections ${and(names)} have no rolls, so their students can’t register.${tail}`;
}

/** Names, one per line. The Class 9 form splits the list on new lines only. */
export const nameLines = (v: string): string[] =>
  v
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);

/** "Class 9 student list" or "3 names of your own", for the phone's list of settings. */
export const classmatesText = (
  v: Pick<RegSettingsInput, 'classmates_source' | 'classmates'>,
  className: string,
) => {
  if (v.classmates_source === 'default') return `${className} student list`;
  const n = nameLines(v.classmates).length;
  return n ? `${n.toLocaleString()} name${n === 1 ? '' : 's'} of your own` : 'No names yet';
};
