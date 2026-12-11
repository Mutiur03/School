import { z } from 'zod';

/** One signed-in device/session of the current user (GET /auth/sessions). */
export const authSessionSchema = z.object({
  /** Session family id; use it for DELETE /auth/sessions/:id. */
  id: z.string(),
  device: z
    .object({
      browser: z.string().optional(),
      os: z.string().optional(),
      type: z.string().optional(),
      name: z.string().optional(),
    })
    .nullable(),
  ip: z.string().nullable(),
  location: z.string().nullable(),
  created_at: z.string(),
  last_used_at: z.string(),
  client: z.enum(['web', 'native']),
  current: z.boolean(),
});
export type AuthSessionItem = z.infer<typeof authSessionSchema>;
