/** What this phone may be told about, per role, and what the Notifications page shows. */
import type { AppRole } from '@/navigation/role-routes';

/** The server's `PUSH_KINDS`. A kind the server doesn't know yet is ignored there. */
export type PushKind = 'notices' | 'results' | 'absences' | 'marksheets';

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

const MARKSHEETS: KindRow = {
  kind: 'marksheets',
  label: 'Marksheets ready',
  hint: 'When the PDFs you asked for are ready',
};

export const KIND_ROWS: Record<AppRole, readonly KindRow[]> = {
  student: [
    NOTICES('you'),
    { kind: 'results', label: 'Results', hint: 'When the school publishes your result' },
    { kind: 'absences', label: 'Absences', hint: 'When you’re marked absent' },
  ],
  teacher: [NOTICES('teachers'), MARKSHEETS],
  admin: [MARKSHEETS],
};

/** The line on the Home card. */
export const ASK_TEXT: Record<AppRole, string> = {
  student: 'Hear about new notices, results and absences, even when the app is closed.',
  teacher: 'Hear about new notices and finished marksheets, even when the app is closed.',
  admin: 'Hear when the marksheets you asked for are ready, even when the app is closed.',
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

/** Not a page: opens the bell's list, where finished marksheets are downloaded. */
export const LIST_URL = '/notification-list';

/**
 * What a tapped notification opens: a plain address inside that role's own part of the app, the
 * bell's list, or nothing. The address comes from outside the app, so anything else is dropped.
 */
export function tapTarget(url: unknown, role: AppRole): { href: string } | 'list' | null {
  if (typeof url !== 'string') return null;
  if (url === LIST_URL) return role === 'student' ? null : 'list';
  if (role === 'admin') return null;
  // Path parts start with a letter, digit or %, so never "." or "..".
  const inside = new RegExp(`^/${role}(/[a-z0-9%][\\w.!~*'()%-]*)+(\\?[\\w=&-]*)?$`, 'i');
  return inside.test(url) ? { href: url } : null;
}
