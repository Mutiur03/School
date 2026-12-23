import { z } from 'zod';

/** Columns of the final result PDF, in their default order with their default titles. */
export const FINAL_RESULT_COLUMNS = {
  rank: 'Rank',
  name: 'Student Name',
  roll: 'Current Roll',
  total: 'Total Marks',
  gpa: 'GPA',
  fails: 'Fail Count',
  next_class: 'Next Class',
  new_roll: 'New Roll',
  result: 'Result',
} as const;
export type FinalResultColumnKey = keyof typeof FINAL_RESULT_COLUMNS;
export const FINAL_RESULT_COLUMN_KEYS = Object.keys(FINAL_RESULT_COLUMNS) as FinalResultColumnKey[];
export const FINAL_RESULT_TITLE_MAX = 30;

/** The graduating (last) class prints Result; every other class prints Next Class and New Roll. */
export const finalResultColumnApplies = (key: FinalResultColumnKey, lastClass: boolean) =>
  key === 'result' ? lastClass : key === 'next_class' || key === 'new_roll' ? !lastClass : true;

/**
 * Where a page says "Withheld" for a student whose result is held: in Rank, or in the next best
 * column when Rank is left out. In the name and roll columns it follows the value.
 */
export const withheldColumn = (keys: readonly FinalResultColumnKey[]) =>
  (['rank', 'result', 'name'] as const).find((k) => keys.includes(k)) ??
  keys.find((k) => k !== 'roll') ??
  'roll';
export const WITHHELD_MARK = ' (Withheld)';
/** A withheld student's cell: who it is and "Withheld", never a mark, a grade or a placement. */
export const withheldCell = (
  key: FinalResultColumnKey,
  value: string,
  keys: readonly FinalResultColumnKey[],
) => {
  const shown = key === 'name' || key === 'roll' ? value : '';
  if (key !== withheldColumn(keys)) return shown || (key === 'result' ? 'Withheld' : '-');
  return shown ? `${shown}${WITHHELD_MARK}` : 'Withheld';
};

/** Order of the students in each class: by rank, or by this year's section and roll. */
export const finalResultSortSchema = z.enum(['rank', 'roll']).default('rank');
export type FinalResultSort = z.infer<typeof finalResultSortSchema>;

/** Chosen columns, left to right. A blank title prints the default one. */
export const finalResultColumnsSchema = z
  .array(
    z
      .object({
        key: z.enum(FINAL_RESULT_COLUMN_KEYS as [FinalResultColumnKey, ...FinalResultColumnKey[]]),
        title: z
          .string()
          .transform((s) => s.replace(/\s+/g, ' ').trim())
          .pipe(z.string().max(FINAL_RESULT_TITLE_MAX))
          .optional(),
      })
      .strict(),
  )
  .min(1, 'Choose at least one column')
  .refine((cols) => new Set(cols.map((c) => c.key)).size === cols.length, {
    message: 'Each column can appear only once',
  });
export type FinalResultColumnChoice = z.infer<typeof finalResultColumnsSchema>[number];

/** `?columns=` of the final result PDF: the list above as JSON. Omitted = every default column. */
export const finalResultColumnsQuerySchema = z
  .string()
  .transform((raw, ctx): unknown => {
    try {
      return JSON.parse(raw);
    } catch {
      ctx.addIssue({ code: 'custom', message: 'columns must be JSON' });
      return z.NEVER;
    }
  })
  .pipe(finalResultColumnsSchema)
  .optional();
