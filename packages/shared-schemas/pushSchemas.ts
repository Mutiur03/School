import { z } from 'zod';

/** What a phone can be told about; each can be switched off on the phone. */
export const PUSH_KINDS = ['notices', 'results', 'absences', 'marksheets'] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

/** PUT /push-devices/current: this phone's Firebase token and the kinds it switched off. */
export const pushDeviceSchema = z.object({
  token: z.string().trim().min(20).max(512),
  // Any short word, not only today's kinds: an older server must not refuse a newer app.
  off: z.array(z.string().max(32)).max(20).default([]),
});
export type PushDeviceData = z.output<typeof pushDeviceSchema>;
