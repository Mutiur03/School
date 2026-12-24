import { z } from 'zod';

/** Public site "I am here" ping. `id` is random, per browser tab, and says nothing about the person. */
export const visitorPingSchema = z.object({ id: z.string().regex(/^[0-9a-f]{32}$/) }).strict();
export type VisitorPing = z.infer<typeof visitorPingSchema>;
