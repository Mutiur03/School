/** Words, days and filters of the Activity page. No React here, so tests can import it. */
import type { ActivityChange, ActivityChanges, ActivityItem } from '@school/shared-schemas';
import type { ActivityFilters } from '@/lib/api/activity';

const DHAKA_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** The entry's clock in Dhaka, read with the UTC getters. Null when the time is unreadable. */
const dhaka = (iso: string) => {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : new Date(ms + DHAKA_MS);
};
const ymdOf = (d: Date) => d.toISOString().slice(0, 10);
export const today = (now = Date.now()) => ymdOf(new Date(now + DHAKA_MS));
export const daysBefore = (ymd: string, n: number) =>
  ymdOf(new Date(Date.parse(`${ymd}T00:00:00Z`) - n * DAY_MS));

/** "3:41 PM" */
export function timeOf(iso: string): string {
  const d = dhaka(iso);
  if (!d) return '–';
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "Thursday 24 December", with the year when asked or when it isn't this one. */
export function dayText(ymd: string, now: string, year = ymd.slice(0, 4) !== now.slice(0, 4)) {
  const d = new Date(`${ymd}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  const text = `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return year ? `${text} ${ymd.slice(0, 4)}` : text;
}
/** Heading over a day's entries: "Today, Thursday 24 December" (phones: "Today"). */
export const dayHeading = (ymd: string, now: string, short = false) =>
  ymd === now ? (short ? 'Today' : `Today, ${dayText(ymd, now)}`) : dayText(ymd, now);

/** "24 Dec 2026, 3:41 PM"; for repeated tries "24 Dec 2026, 12:44 to 12:48 PM". */
export function whenText(item: Pick<ActivityItem, 'at' | 'first_at'>, withDay = true): string {
  const d = dhaka(item.at);
  if (!d) return '–';
  const end = timeOf(item.at);
  const start = item.first_at ? timeOf(item.first_at) : end;
  const range =
    start === end
      ? end
      : start.slice(-2) === end.slice(-2)
        ? `${start.slice(0, -3)} to ${end}`
        : `${start} to ${end}`;
  if (!withDay) return range;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]!.slice(0, 3)} ${d.getUTCFullYear()}, ${range}`;
}

export interface ActivityDay {
  day: string;
  items: ActivityItem[];
}
/** Entries under their day, in the order the server sent them (newest first). */
export function byDay(items: readonly ActivityItem[]): ActivityDay[] {
  const days: ActivityDay[] = [];
  for (const item of items) {
    const d = dhaka(item.at);
    const day = d ? ymdOf(d) : '';
    const last = days.at(-1);
    if (last?.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }
  return days;
}

export interface ActivityGroup {
  item: ActivityItem;
  /** Older entries that say the same thing, right after it. */
  more: ActivityItem[];
}
/** Joins neighbouring entries with the same person, school and words ("3 times since 5:09 PM"). */
export function joinRepeats(items: readonly ActivityItem[]): ActivityGroup[] {
  const sig = (i: ActivityItem) =>
    JSON.stringify([i.actor, i.school?.id ?? null, i.area, i.action, i.title, i.detail]);
  const out: ActivityGroup[] = [];
  for (const item of items) {
    const last = out.at(-1);
    if (last && sig(last.item) === sig(item)) last.more.push(item);
    else out.push({ item, more: [] });
  }
  return out;
}
export const repeatText = (g: ActivityGroup) =>
  g.more.length ? `${g.more.length + 1} times since ${timeOf(g.more.at(-1)!.at)}` : '';

/** The two lines of the Who column. `me`: the signed-in super admin, shown as "You". */
export function whoOf(
  { actor }: Pick<ActivityItem, 'actor'>,
  me?: number | string | null,
): { name: string; role: string } {
  switch (actor.role) {
    case 'public':
      return { name: 'Website visitor', role: 'Public form' };
    case 'unknown':
      return { name: 'Not signed in', role: 'Unknown person' };
    case 'super_admin':
      return {
        name:
          me != null && String(me) === String(actor.id) ? 'You' : (actor.name ?? 'Platform team'),
        role: 'Super Admin',
      };
    default: {
      const role = { admin: 'Admin', teacher: 'Teacher', student: 'Student' }[actor.role];
      return { name: actor.name ?? `A deleted ${role.toLowerCase()}`, role };
    }
  }
}

const noSuchLogin = (item: Pick<ActivityItem, 'detail'>) =>
  /doesn[’']t exist$/.test(item.detail ?? '');

/** The line under the title: names, and the tries of a failed sign-in. */
export function detailOf(item: ActivityItem): string {
  if (item.action !== 'failed') return item.detail ?? '';
  return [
    item.detail,
    noSuchLogin(item) ? null : 'wrong password',
    item.tries > 1 ? `${item.tries} tries` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** "Someone tried the admin login office.lmhs" */
export function failedText(item: ActivityItem): string {
  const login = item.detail ?? 'a login';
  const lower = login.charAt(0).toLowerCase() + login.slice(1);
  if (!item.detail) return 'Someone tried to sign in';
  if (noSuchLogin(item)) return `Someone tried ${/^[aeiou]/.test(lower) ? 'an' : 'a'} ${lower}`;
  return `Someone tried the ${lower}`;
}
export const triesText = (item: ActivityItem) =>
  `${item.tries}, ${noSuchLogin(item) ? 'no such login' : 'wrong password'}`;

/** What to do about a failed sign-in, when the login is real. */
export function failedAdvice(item: ActivityItem, platform: boolean): string | null {
  if (item.action !== 'failed' || noSuchLogin(item)) return null;
  if (platform) return 'If this wasn’t the owner of this login, change its password.';
  return /^Admin /.test(item.detail ?? '')
    ? 'If this wasn’t someone from your office, ask the platform team to change the password.'
    : 'If this wasn’t the owner of this login, reset its password.';
}

const isApple = (item: ActivityItem) => /ios|iphone|ipad/i.test(item.device?.os ?? '');
export const clientText = (item: ActivityItem) =>
  item.client === 'web' ? 'Web' : isApple(item) ? 'iPhone app' : 'Android app';

/** "Android app, Redmi 12" / "Web, Chrome on Windows" */
export function deviceText(item: ActivityItem): string {
  const d = item.device;
  const more =
    item.client === 'native'
      ? (d?.name ?? d?.os)
      : d?.browser && d.os
        ? `${d.browser} on ${d.os}`
        : (d?.browser ?? d?.os);
  return more ? `${clientText(item)}, ${more}` : clientText(item);
}

export const placeText = (item: Pick<ActivityItem, 'location'>) =>
  item.location ? `Near ${item.location}` : 'Unknown';

/** Red tile: something went away, or someone could not get in. */
export const isRed = (item: Pick<ActivityItem, 'action'>) =>
  item.action === 'deleted' || item.action === 'failed';

// ---- Filters ------------------------------------------------------------------------------

export type DateChoice = 'today' | '7' | '30' | 'pick';
export const DATE_CHOICES: readonly { value: DateChoice; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: 'pick', label: 'Pick dates' },
];

export interface FilterState {
  who: string;
  area: ActivityFilters['area'] | 'all';
  action: ActivityFilters['action'] | 'all';
  dates: DateChoice;
  from: string;
  to: string;
  /** Super admin only; 0 = every school. */
  school: number;
}
export const NO_FILTERS: FilterState = {
  who: 'all',
  area: 'all',
  action: 'all',
  dates: '7',
  from: '',
  to: '',
  school: 0,
};

/** How many filters are away from their start. */
export const activeFilters = (f: FilterState) =>
  [f.who !== 'all', f.area !== 'all', f.action !== 'all', f.dates !== '7', f.school !== 0].filter(
    Boolean,
  ).length;

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export function toQuery(f: FilterState, search: string, now: string): ActivityFilters {
  const range =
    f.dates === 'pick'
      ? { from: isDay(f.from) ? f.from : undefined, to: isDay(f.to) ? f.to : undefined }
      : { from: f.dates === 'today' ? now : daysBefore(now, f.dates === '7' ? 6 : 29), to: now };
  return {
    search: search.trim() || undefined,
    who: f.who === 'all' ? undefined : f.who,
    area: f.area === 'all' ? undefined : f.area,
    action: f.action === 'all' ? undefined : f.action,
    school: f.school || undefined,
    ...range,
  };
}

/** "1 to 25 of 214 entries" */
export const rangeText = (page: number, limit: number, shown: number, total: number) => {
  const first = (page - 1) * limit + 1;
  return `${first} to ${first + shown - 1} of ${total.toLocaleString('en')} ${total === 1 ? 'entry' : 'entries'}`;
};

// ---- What changed -------------------------------------------------------------------------

export interface ChangeTab {
  id: 'changed' | 'first';
  label: string;
  rows: ActivityChange[];
  /** Rows name a student each (one save for many). */
  people: boolean;
}

/** The lists an entry has: old and new values, and values saved for the first time. */
export function changeTabs(changes: ActivityChanges | null): ChangeTab[] {
  const tabs: ChangeTab[] = [];
  const add = (id: ChangeTab['id'], label: string, rows: ActivityChange[] = []) => {
    if (rows.length) tabs.push({ id, label, rows, people: rows.some((r) => !!r.who) });
  };
  add('changed', 'Changed', changes?.changed);
  add('first', 'First entry', changes?.first);
  return tabs;
}
