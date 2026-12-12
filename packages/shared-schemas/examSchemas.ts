import { CLASS_MAX, CLASS_MIN } from './classSchemas.js';
import { z } from 'zod';

export const examTypeSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  is_year_end: z.boolean().optional().default(false),
  sort_order: z.coerce
    .number()
    .int()
    .min(0, 'Sort order must be 0 or greater')
    .max(2_147_483_647, 'Sort order is too large')
    .optional()
    .default(0),
  assign_to_new_schools: z.boolean().optional().default(false),
  school_ids: z.array(z.coerce.number().int().positive()).optional(),
});

export type ExamTypeSchemaData = z.infer<typeof examTypeSchema>;

export const schoolExamTypesSchema = z.object({
  exam_type_ids: z.array(z.coerce.number().int().positive()),
});

export const createExamSchema = z.object({
  exam_type_id: z.coerce.number().int().positive('Exam type is required'),
  exam_year: z.coerce.number().int().min(2000).max(2100),
  levels: z
    .array(z.coerce.number().int().min(CLASS_MIN).max(CLASS_MAX))
    .min(1, 'Select at least one class'),
  start_date: z.string().trim().min(1, 'Start date is required'),
  end_date: z.string().trim().min(1, 'End date is required'),
  result_date: z.string().trim().min(1, 'Result date is required'),
  return_date: z.string().trim().optional(),
});

export const addExamsSchema = z.object({
  exams: z.array(createExamSchema).min(1, 'At least one exam is required'),
});

export type CreateExamSchemaData = z.infer<typeof createExamSchema>;
export type AddExamsSchemaData = z.infer<typeof addExamsSchema>;

/** Body of `PATCH /exams/:id`: any subset of the create fields. */
export const updateExamSchema = createExamSchema.partial();
export type UpdateExamSchemaData = z.infer<typeof updateExamSchema>;

/** Body of `PATCH /exams/:id/visibility`. */
export const examVisibilitySchema = z.object({ visible: z.boolean() }).strict();
export type ExamVisibilityData = z.infer<typeof examVisibilitySchema>;

/** Body of `PUT /exams/:id/routine`: the R2 key returned by `GET /exams/upload-url` after the PUT. */
export const examRoutineSchema = z
  .object({ key: z.string().trim().min(1, 'File key is required') })
  .strict();
export type ExamRoutineData = z.infer<typeof examRoutineSchema>;
