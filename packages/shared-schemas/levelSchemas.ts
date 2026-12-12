import { CLASS_MAX, CLASS_MIN } from './classSchemas.js';
import { z } from 'zod';
import { SECTION } from './regex.js';

export const levelFormSchema = z.object({
  class_name: z.coerce
    .number()
    .int()
    .min(CLASS_MIN, 'Class is required')
    .max(CLASS_MAX, 'Max class is 12'),
  section: z.string().trim().regex(SECTION, 'Invalid section'),
  year: z.coerce.number().int().min(2000).max(2100),
  teacher_id: z.coerce.number().int().min(1, 'Teacher is required'),
});

export type LevelFormSchemaData = z.infer<typeof levelFormSchema>;
