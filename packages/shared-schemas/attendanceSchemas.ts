import { z } from 'zod';

export const attendanceStatusSchema = z.enum(['present', 'absent', 'run-awayed']);
export type AttendanceStatus = z.infer<typeof attendanceStatusSchema>;

/** Class + day an attendance SMS run covers (`date` is the school calendar day, YYYY-MM-DD). */
export const attendanceSmsSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
    level: z.number().int().positive(),
    section: z.string().trim().min(1, 'Section is required'),
    year: z.number().int().positive(),
  })
  .strict();
export type AttendanceSmsData = z.infer<typeof attendanceSmsSchema>;

/** Body of `POST /attendance`: upsert marks; with `sms` the guardians are texted right after. */
export const saveAttendanceSchema = z
  .object({
    records: z.array(
      z
        .object({
          studentId: z.number().int().positive(),
          date: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date'),
          status: attendanceStatusSchema,
          /**
           * The saved status this mark started from (null = none yet). When someone else changed it
           * since, the mark is not saved. Equal to `status` = not marked here: whatever is saved
           * stays, and `status` is only stored when nothing is.
           */
          base: attendanceStatusSchema.nullable().optional(),
        })
        .strict(),
    ),
    sms: attendanceSmsSchema.optional(),
  })
  .strict();
export type SaveAttendanceData = z.infer<typeof saveAttendanceSchema>;
