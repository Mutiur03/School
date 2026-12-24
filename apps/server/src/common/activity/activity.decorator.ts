import { SetMetadata } from '@nestjs/common';
import type { ActivityAction, ActivityArea } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';

export const ACTIVITY = 'activity';
export const NO_ACTIVITY = 'noActivity';

export interface ActivityContext {
  db: PrismaClient;
  /** Null on platform routes; there the school is a path param (see `school`). */
  schoolId: number | null;
  /** As sent: path params are strings and the body is not validated yet in `target`. */
  params: Record<string, string>;
  body: any;
  /** What the handler returned. Undefined in `target`, which runs before it. */
  result?: any;
  /** What `target` returned. */
  target?: string | null;
}

/** One value of a thing, read before and after the save. `id` tells same-named rows apart. */
export interface ActivityValue {
  id?: number | string;
  who?: string;
  roll?: number;
  label: string;
  value: string | null;
}

type Text = string | null | undefined;

export interface ActivitySpec {
  area: ActivityArea;
  action: ActivityAction;
  /** Past tense, as the page shows it: "Deleted a student". */
  title: string | ((c: ActivityContext) => string);
  /** Names the thing before the handler runs, for edits and deletes (`common/activity/targets.ts`). */
  target?: (c: ActivityContext) => Promise<Text>;
  /** The line under the title, built after success. Defaults to `target`. Names only, no contents. */
  detail?: (c: ActivityContext) => Text | Promise<Text>;
  /** Read before and after the handler; what differs becomes the old and new values (`values.ts`). */
  values?: (c: ActivityContext) => Promise<ActivityValue[]>;
  /** Platform routes: the school it was done to. Leave out when it covers every school. */
  school?: (c: ActivityContext) => number | null;
  /** False = nothing really happened, record nothing. */
  when?: (c: ActivityContext) => boolean;
  /** Login routes: whose login. The person comes from the response; wrong passwords are recorded too. */
  login?: 'admin' | 'teacher' | 'student' | 'super_admin';
}

/**
 * Put on every handler that writes: the activity interceptor records it after it succeeded.
 * `activity.http.spec.ts` fails when a POST/PUT/PATCH/DELETE handler has neither this nor
 * `@NoActivity()`.
 */
export const Activity = (
  area: ActivityArea,
  action: ActivityAction,
  title: ActivitySpec['title'],
  more: Omit<ActivitySpec, 'area' | 'action' | 'title'> = {},
) => SetMetadata(ACTIVITY, { area, action, title, ...more } satisfies ActivitySpec);

/** A handler that is not a user action worth a record (a lookup sent as POST, an upload link...). */
export const NoActivity = (reason: string) => SetMetadata(NO_ACTIVITY, reason);
