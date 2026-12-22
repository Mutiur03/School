/** What this phone may be told about, per role, and what the Notifications page shows. */
import type { AppRole } from '@/navigation/role-routes';

/** The server's `PUSH_KINDS`. A kind the server doesn't know yet is ignored there. */
export type PushKind = 'notices';

export interface KindRow {
  kind: PushKind;
  label: string;
  hint: string;
}

const NOTICES = (who: string): KindRow => ({
  kind: 'notices',
  label: 'Notices',
  hint: `New notices for ${who} or the whole school`,
});

/** A role with no rows has no Notifications page. */
export const KIND_ROWS: Record<AppRole, readonly KindRow[]> = {
  student: [NOTICES('you')],
  teacher: [NOTICES('teachers')],
  admin: [],
};

/**
 * granted: Android shows them. ask: Android can still ask the person. blocked: only the phone's own
 * settings can allow them now.
 */
export type PushPermission = 'granted' | 'ask' | 'blocked';

/** Kept per school, role and person on this phone. */
export interface PushChoice {
  /** Not set until they pick: then a phone that already allows notifications has them on. */
  on?: boolean;
  off: string[];
  /** "Not now" on Home: the card stays away on this phone. */
  notNow?: boolean;
}

export const NO_CHOICE: PushChoice = { off: [] };

export function parseChoice(raw: string | null): PushChoice {
  if (!raw) return NO_CHOICE;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return NO_CHOICE;
    const { on, off, notNow } = v as Record<string, unknown>;
    return {
      ...(typeof on === 'boolean' && { on }),
      ...(notNow === true && { notNow }),
      off: Array.isArray(off) ? off.filter((k): k is string => typeof k === 'string') : [],
    };
  } catch {
    return NO_CHOICE;
  }
}

export type PushView = 'on' | 'off' | 'blocked';

export const viewOf = (permission: PushPermission, choice: PushChoice): PushView =>
  permission === 'blocked'
    ? 'blocked'
    : permission === 'granted' && choice.on !== false
      ? 'on'
      : 'off';

/** The card on Home: only while Android can still ask and they haven't answered here. */
export const shouldAsk = (permission: PushPermission, choice: PushChoice): boolean =>
  permission === 'ask' && choice.on === undefined && !choice.notNow;

export const toggled = (off: readonly string[], kind: PushKind, on: boolean): string[] =>
  on ? off.filter((k) => k !== kind) : [...new Set([...off, kind])];

/**
 * The page a tapped notification opens: a plain address inside that role's own part of the app, or
 * null. The address comes from outside the app, so anything else is dropped.
 */
export function tapHref(url: unknown, role: AppRole): string | null {
  if (typeof url !== 'string' || role === 'admin') return null;
  const inside = new RegExp(`^/${role}(/[a-z0-9-]+)+(\\?[a-z0-9_=&-]*)?$`, 'i');
  return inside.test(url) ? url : null;
}
