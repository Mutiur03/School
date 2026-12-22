/** Registration settings form (validated client-side; the server re-validates with the shared
 * class6/8/9/JSE RegistrationSettingsSchema, which regSettingsBody's output matches). */
import { sectionSetting } from '@school/shared-schemas';
import { z } from 'zod';
import type { RegSettings, RegSettingsInput } from '@/lib/api';
import { nameLines, rollList } from './forms/settings-model';

const rollRange = z
  .string()
  .trim()
  .refine((v) => v === '' || rollList(v) !== null, 'Use rolls or ranges like 01-39, 41-50');

export const regSettingsFormSchema = z.object({
  year: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Enter a 4-digit year'),
  reg_open: z.boolean(),
  sections: z.array(z.object({ section: z.string(), rolls: rollRange, instruction: z.string() })),
  attachment_instruction: z.string(),
  classmates: z.string(),
  classmates_source: z.enum(['default', 'custom']),
}) satisfies z.ZodType<RegSettingsInput>;

/** `sections`: the program class's sections ([] or [''] = a class without sections → one '' row). */
export const regFormValues = (
  s: RegSettings | undefined,
  year: string,
  sections: string[],
): RegSettingsInput => ({
  year: s ? String(s.year) : year,
  reg_open: s?.reg_open ?? false,
  sections: (sections.length ? sections : ['']).map((section) => {
    const saved = sectionSetting(s?.sections, section);
    return { section, rolls: saved?.rolls ?? '', instruction: saved?.instruction ?? '' };
  }),
  attachment_instruction: s?.attachment_instruction ?? '',
  // Lists saved with commas open one name per line (the Class 9 form reads only those).
  classmates: s?.classmates_source === 'custom' ? nameLines(s.classmates).join('\n') : '',
  classmates_source: s?.classmates_source ?? 'default',
});
