import { z } from 'zod';

/**
 * A school's classes. `class` is the grade number (1-12); pre-primary classes
 * use -2 Play, -1 Nursery, 0 KG so plain numeric order is the school order.
 * An empty `sections` list means the class has no sections (stored as '').
 */
export const CLASS_MIN = -2;
export const CLASS_MAX = 12;

export interface SchoolClass {
  class: number;
  sections: string[];
}

const EN = [
  'Play',
  'Nursery',
  'KG',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
];
const BN = [
  'প্লে',
  'নার্সারি',
  'কেজি',
  'প্রথম',
  'দ্বিতীয়',
  'তৃতীয়',
  'চতুর্থ',
  'পঞ্চম',
  'ষষ্ঠ',
  'সপ্তম',
  'অষ্টম',
  'নবম',
  'দশম',
  'একাদশ',
  'দ্বাদশ',
];

/** Default name of a grade: "Six" / "ষষ্ঠ", "KG" / "কেজি". Unknown numbers fall back to the number. */
export function defaultClassName(cls: number, lang: 'en' | 'bn' = 'en'): string {
  return (lang === 'bn' ? BN : EN)[cls - CLASS_MIN] ?? String(cls);
}

/** Name of a class: "Six" / "ষষ্ঠ", "KG" / "কেজি". Same for every school. */
export const className = defaultClassName;

/** "Class Six", "Play", "KG": pre-primary names stand alone. */
export function classLabel(cls: number, lang: 'en' | 'bn' = 'en'): string {
  const name = className(cls, lang);
  if (cls < 1) return name;
  return lang === 'bn' ? `${name} শ্রেণি` : `Class ${name}`;
}

/** Sections of a class: [''] when it has none, so callers can always loop. */
export function sectionsOf(cls: number, classes?: readonly SchoolClass[] | null): string[] {
  const list = classes?.find((c) => c.class === cls)?.sections ?? [];
  return list.length ? list : [''];
}

/** Bangladesh curriculum: classes 9-12 study in groups (Science/Humanities/Commerce) with a 4th subject. */
export const hasGroups = (cls: number) => cls >= 9 && cls <= 12;

/** The class after `cls` in the school's list; null for the last (graduating) class. */
export function nextClass(cls: number, classes: readonly SchoolClass[]): number | null {
  const sorted = classes.map((c) => c.class).sort((a, b) => a - b);
  return sorted.find((c) => c > cls) ?? null;
}

const SECTION_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .-]{0,19}$/u;

export const schoolClassSchema = z
  .object({
    class: z.number().int().min(CLASS_MIN).max(CLASS_MAX),
    sections: z
      .array(
        z
          .string()
          .trim()
          .regex(SECTION_NAME, 'Section: letters/digits, up to 20 characters')
          .refine((s) => s.toUpperCase() !== 'ALL', 'Section cannot be named ALL'),
      )
      .max(26)
      .refine((s) => new Set(s.map((x) => x.toUpperCase())).size === s.length, 'Duplicate section'),
  })
  .strict();

export const schoolClassesSchema = z
  .array(schoolClassSchema)
  .min(1, 'Add at least one class')
  .refine((rows) => new Set(rows.map((r) => r.class)).size === rows.length, 'Duplicate class');

export type SchoolClassesData = z.infer<typeof schoolClassesSchema>;

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/**
 * Class number from free text a school typed ("6", "Six", "Class Six", "৬", "ষষ্ঠ শ্রেণি", "KG");
 * null when it is not a class. Exact names only: "16" is not class 6.
 */
export function classFromLabel(label: unknown): number | null {
  const s = String(label ?? '')
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .replace(/^\s*(class|শ্রেণি)\s*/i, '')
    .replace(/\s*(শ্রেণি|শ্রেণী)\s*$/, '')
    .trim()
    .toLowerCase();
  if (!s) return null;
  if (/^-?\d+$/.test(s)) {
    const n = Number(s);
    return n >= CLASS_MIN && n <= CLASS_MAX ? n : null;
  }
  for (let cls = CLASS_MIN; cls <= CLASS_MAX; cls++) {
    if (defaultClassName(cls).toLowerCase() === s || defaultClassName(cls, 'bn') === s) return cls;
  }
  return null;
}

/** Admission settings per class, keyed by class number ("6"). */
export const admissionClassSettingSchema = z.object({
  user_id: z.string().optional(),
  attachment_instruction: z.string().optional(),
  list_type: z.string().optional(),
  serial_no: z.string().optional(),
});
export const admissionClassSettingsSchema = z.record(
  z.string().regex(/^-?\d{1,2}$/, 'Class key must be a class number'),
  admissionClassSettingSchema,
);
export type AdmissionClassSettings = z.infer<typeof admissionClassSettingsSchema>;

/** Registration settings per section name ('' = class without sections). */
export const registrationSectionSettingSchema = z.object({
  rolls: z.string().nullish(),
  instruction: z.string().nullish(),
});
export const registrationSectionsSchema = z.record(
  z.string().max(20),
  registrationSectionSettingSchema,
);
export type RegistrationSections = z.infer<typeof registrationSectionsSchema>;

/** A section's entry in a sections map, matching the name case-insensitively. */
export function sectionSetting<T>(map: Record<string, T> | null | undefined, section: string) {
  if (!map) return undefined;
  const want = section.trim().toUpperCase();
  const key = Object.keys(map).find((k) => k.trim().toUpperCase() === want);
  return key === undefined ? undefined : map[key];
}
