/** School classes: display helpers and the Classes & Sections editor logic, pure for tests. */
import { CLASS_MAX, CLASS_MIN, classLabel, type SchoolClass } from '@school/shared-schemas';

/** "Class Six A", "KG" (no section), "Class Nine" (section '' or 'ALL'). */
export const classSectionLabel = (cls: number, section?: string | null) => {
  const name = classLabel(cls);
  return section && section !== 'ALL' ? `${name} ${section}` : name;
};

/**
 * Select value for an "All classes" option. Never a grade (KG is 0), so 0 can't mean "all";
 * keep `null` in state and map with `cls ?? ALL_CLASSES` / `c === ALL_CLASSES ? null : c`.
 */
export const ALL_CLASSES = -100;

/** Compact pill text: "6A", "6 Rose", "KG", "Play B". */
export const shortClassLabel = (cls: number, section: string) => {
  const name = cls >= 1 ? String(cls) : classLabel(cls);
  if (!section) return name;
  return cls >= 1 && section.length === 1 ? `${name}${section}` : `${name} ${section}`;
};

/** Grades (Play..12) the school has not added yet. */
export const missingClasses = (rows: readonly SchoolClass[]) =>
  Array.from({ length: CLASS_MAX - CLASS_MIN + 1 }, (_, i) => CLASS_MIN + i).filter(
    (c) => !rows.some((r) => r.class === c),
  );

/**
 * Adds a grade, keeping the list in class order. It starts with the sections of the nearest class
 * below it (else above), since neighbouring classes usually share their sections.
 */
export function addClass(rows: readonly SchoolClass[], cls: number): SchoolClass[] {
  if (rows.some((r) => r.class === cls)) return [...rows];
  const below = [...rows].reverse().find((r) => r.class < cls);
  const near = below ?? rows.find((r) => r.class > cls);
  return [...rows, { class: cls, sections: [...(near?.sections ?? [])] }].sort(
    (a, b) => a.class - b.class,
  );
}

/** Grade bands for the class picker, Play..12. */
export const CLASS_BANDS = [
  { id: 'pre-primary', label: 'Pre-primary', classes: [-2, -1, 0] },
  { id: 'primary', label: 'Primary', classes: [1, 2, 3, 4, 5] },
  { id: 'secondary', label: 'Secondary', classes: [6, 7, 8, 9, 10] },
  { id: 'higher-secondary', label: 'Higher secondary', classes: [11, 12] },
] as const;

/** This year's students per section of each class ('' = class without sections). */
export type StudentCounts = ReadonlyMap<number, Readonly<Record<string, number>>>;

export const studentsInClass = (counts: StudentCounts, cls: number) =>
  Object.values(counts.get(cls) ?? {}).reduce((n, c) => n + c, 0);

/** A section the server would refuse to remove: it has students this year. */
export const sectionLocked = (counts: StudentCounts, cls: number, section: string) =>
  (counts.get(cls)?.[section.trim()] ?? 0) > 0;

/** Turns a band on (adds its missing grades) or off (drops its grades that have no students). */
export function setBand(
  rows: readonly SchoolClass[],
  classes: readonly number[],
  on: boolean,
  counts: StudentCounts,
): SchoolClass[] {
  if (on) return classes.reduce<SchoolClass[]>((acc, c) => addClass(acc, c), [...rows]);
  return rows.filter((r) => !classes.includes(r.class) || studentsInClass(counts, r.class) > 0);
}

/** "A".."D" for n = 4 (n = 0: no sections). */
export const letterSections = (n: number) =>
  Array.from({ length: Math.min(n, 26) }, (_, i) => String.fromCharCode(65 + i));

/**
 * Gives every class these sections, keeping any section that still has students (the server
 * would refuse to drop it).
 */
export function copySectionsToAll(
  rows: readonly SchoolClass[],
  sections: readonly string[],
  counts: StudentCounts,
): SchoolClass[] {
  return rows.map((r) => {
    const kept = r.sections.filter(
      (s) =>
        sectionLocked(counts, r.class, s) &&
        !sections.some((x) => x.toUpperCase() === s.toUpperCase()),
    );
    return { ...r, sections: [...sections, ...kept] };
  });
}

/** Short list of what Save will change, e.g. ["Added Class Five", "Class Six: added C"]. */
export function changeSummary(before: readonly SchoolClass[], after: readonly SchoolClass[]) {
  const out: string[] = [];
  for (const a of after) {
    const b = before.find((x) => x.class === a.class);
    if (!b) {
      out.push(`Added ${classLabel(a.class)}`);
      continue;
    }
    const added = a.sections.filter((s) => !b.sections.includes(s));
    const removed = b.sections.filter((s) => !a.sections.includes(s));
    const parts = [
      added.length ? `added ${added.join(', ')}` : '',
      removed.length ? `removed ${removed.join(', ')}` : '',
    ].filter(Boolean);
    if (parts.length) out.push(`${classLabel(a.class)}: ${parts.join('; ')}`);
  }
  for (const b of before) {
    if (!after.some((a) => a.class === b.class)) out.push(`Removed ${classLabel(b.class)}`);
  }
  return out;
}

/** First unused letter A-Z for a new section chip ('' once all 26 are taken). */
export function nextSection(sections: readonly string[]): string {
  const used = new Set(sections.map((s) => s.trim().toUpperCase()));
  for (let i = 0; i < 26; i++) {
    const l = String.fromCharCode(65 + i);
    if (!used.has(l)) return l;
  }
  return '';
}

/** Body for PUT: trimmed section names. */
export const toPayload = (rows: readonly SchoolClass[]): SchoolClass[] =>
  rows.map((r) => ({
    class: r.class,
    sections: r.sections.map((s) => s.trim()),
  }));

/** Zod issues → first message per row index; issues on the whole list go under -1. */
export function rowErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): Record<number, string> {
  const out: Record<number, string> = {};
  for (const i of issues) {
    const row = typeof i.path[0] === 'number' ? i.path[0] : -1;
    out[row] ??= i.message;
  }
  return out;
}
