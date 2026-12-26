/**
 * Words and numbers for the App usage page (mockup "School app usage page"): the one-line
 * answers under each question, the chart's bars and label, the version rows and the "when"
 * text beside each person. Pure, so it is tested without rendering.
 */
import type { AppUsagePerson, AppUsageSummary, AppVersionStatus } from '@/lib/api/app-usage';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 24 * 60 * 60 * 1000;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const parts = (ymd: string) => {
  const [y = 1970, m = 1, d = 1] = ymd.split('-').map((x) => Number.parseInt(x, 10));
  return new Date(Date.UTC(y, m - 1, d));
};
/** Calendar day in Asia/Dhaka (UTC+6), YYYY-MM-DD: the server counts days the same way. */
export const dhakaDay = (iso: string) =>
  new Date(new Date(iso).getTime() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) =>
  Math.round((parts(to).getTime() - parts(from).getTime()) / DAY_MS);

/** "13 Dec" */
export const shortDate = (ymd: string) => {
  const d = parts(ymd);
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
};
/** "Sun 13 Dec", with "Today, " in front for today. */
export const dayTitle = (ymd: string, today: string) =>
  `${ymd === today ? 'Today, ' : ''}${DAY[parts(ymd).getUTCDay()]} ${shortDate(ymd)}`;

/** When a phone was added: "Today", "Yesterday" or "10 Dec". */
export function installedWhen(iso: string, today: string): string {
  const day = dhakaDay(iso);
  const n = daysBetween(day, today);
  if (n <= 0) return 'Today';
  if (n === 1) return 'Yesterday';
  return shortDate(day);
}

/** When a phone was last used: "Today", "Yesterday", "3 days ago", then the date. */
export function lastUsed(iso: string, today: string): string {
  const day = dhakaDay(iso);
  const n = daysBetween(day, today);
  if (n <= 0) return 'Today';
  if (n === 1) return 'Yesterday';
  if (n < 30) return `${n} days ago`;
  return shortDate(day);
}

/** Active time: 0 -> "", 45 -> "45m", 80 -> "1h 20m", 120 -> "2h". */
export function duration(minutes: number): string {
  if (minutes <= 0) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

/** Two letters for the round avatar: "Rahima Akter" → "RA", "rupsha_admin" → "RU". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0]![0]}${words[1]![0]}`.toUpperCase();
  return (words[0] ?? '?').slice(0, 2).toUpperCase();
}

/** "Teacher at Rupsha Girls School" */
export const personSub = (p: Pick<AppUsagePerson, 'role' | 'school'>) =>
  p.school ? `${p.role} at ${p.school}` : p.role;

/** The page's first day: counting started today, so daily numbers and versions are thin. */
export const isFirstDay = (s: AppUsageSummary) =>
  s.countingSince === null || s.countingSince === s.today;

/** "updated 2 minutes ago" for the stamp under the title. */
export function updatedAgo(updatedAt: string, now: number): string {
  const min = Math.max(0, Math.floor((now - new Date(updatedAt).getTime()) / 60_000));
  if (min < 1) return 'updated just now';
  if (min < 60) return `updated ${plural(min, 'minute')} ago`;
  const h = Math.floor(min / 60);
  return `updated ${plural(h, 'hour')} ago`;
}

const roundTo10 = (n: number) => (n >= 30 ? Math.round(n / 10) * 10 : n);

/** Under "How many people use it?" */
export function peopleAnswer(s: AppUsageSummary): string {
  if (isFirstDay(s)) {
    return `${plural(s.totals.peopleToday, 'person', 'people')} today. Daily numbers build up from here.`;
  }
  const most =
    s.totals.appToday + s.totals.webToday === 0
      ? ''
      : s.totals.appToday >= s.totals.webToday
        ? ' Most use the phone app.'
        : ' Most use the website.';
  if (s.usualSchoolDay === null) {
    return `${plural(s.totals.peopleToday, 'person', 'people')} today.${most}`;
  }
  const usual = roundTo10(s.usualSchoolDay);
  let trend = '';
  if (s.monthAgoSchoolDay !== null) {
    const before = roundTo10(s.monthAgoSchoolDay);
    if (before < usual) trend = `, up from ${before} a month ago`;
    else if (before > usual) trend = `, down from ${before} a month ago`;
    else trend = ', the same as a month ago';
  }
  return `About ${plural(usual, 'person', 'people')} on a school day${trend}.${most}`;
}

const ROLE_PLURAL = { student: 'students', teacher: 'teachers', admin: 'admins' } as const;

/** Under "Who installed it?" */
export function installAnswer(s: AppUsageSummary): string {
  const all = s.totals.phones;
  if (isFirstDay(s)) {
    return `${plural(all, 'phone')} ${all === 1 ? 'has' : 'have'} it. New installs are counted from today.`;
  }
  const n = s.totals.newThisMonth;
  if (n === 0) return `${plural(all, 'phone')} in all. None were added this month.`;
  const top = (Object.keys(s.newRoles) as (keyof typeof s.newRoles)[]).reduce((a, b) =>
    s.newRoles[b] > s.newRoles[a] ? b : a,
  );
  const by = n === 1 ? '' : s.newRoles[top] * 2 > n ? `, most of them by ${ROLE_PLURAL[top]}` : '';
  return `${plural(all, 'phone')} in all. ${n} ${n === 1 ? 'was' : 'were'} added this month${by}.`;
}

/** Under "Which version are they on?" */
export function versionAnswer(s: AppUsageSummary): string {
  if (isFirstDay(s)) return 'Phones show their version once they open the new app.';
  const { upToDate, updateWaiting, cantOpen } = s.versions;
  const known = upToDate + updateWaiting + cantOpen;
  if (known === 0) return "No phone has opened the new app yet, so versions aren't known.";
  const lead =
    upToDate === known
      ? 'Everyone is up to date.'
      : upToDate * 2 >= known
        ? 'Most are up to date.'
        : 'Most are waiting to update.';
  if (cantOpen > 0) {
    return `${lead} ${plural(cantOpen, 'person', 'people')} can't open the app until they reinstall.`;
  }
  if (updateWaiting > 0 && upToDate !== known) {
    return `${lead} ${updateWaiting} will be asked to update next time they open it.`;
  }
  return lead;
}

/** The grey line under the version rows. Empty when every phone's version is known. */
export function unknownNote(s: AppUsageSummary): string {
  const n = s.versions.unknown;
  if (n === 0) return '';
  if (isFirstDay(s)) {
    return `${plural(n, 'phone')} ${n === 1 ? "hasn't" : "haven't"} opened the new app yet.`;
  }
  return `${n} more ${n === 1 ? "phone hasn't" : "phones haven't"} opened the app since we started counting, so ${n === 1 ? 'its' : 'their'} version isn't known yet.`;
}

export interface StatusRow {
  key: Exclude<AppVersionStatus, 'unknown'>;
  label: string;
  note: string;
  n: number;
  /** Share of the phones whose version is known, 0..1. */
  share: number;
}

/** The three version rows, in the mockup's order. */
export function statusRows(s: AppUsageSummary): StatusRow[] {
  const first = isFirstDay(s);
  const { upToDate, updateWaiting, cantOpen } = s.versions;
  const known = upToDate + updateWaiting + cantOpen;
  const share = (n: number) => (known ? n / known : 0);
  const later = 'Shows once they open the app.';
  return [
    {
      key: 'upToDate',
      label: 'Up to date',
      note: 'On the newest version.',
      n: upToDate,
      share: share(upToDate),
    },
    {
      key: 'updateWaiting',
      label: 'Update waiting',
      note: first && !updateWaiting ? later : 'The app asks them to update next time they open it.',
      n: updateWaiting,
      share: share(updateWaiting),
    },
    {
      key: 'cantOpen',
      label: "Can't open the app",
      note: first && !cantOpen ? later : 'Too old to open. They must reinstall.',
      n: cantOpen,
      share: share(cantOpen),
    },
  ];
}

export interface Bar {
  day: string;
  people: number | null;
  before: number | null;
  off: boolean;
  /** Bar height as a share of the chart, 0..1. */
  h: number;
  aria: string;
}

/** The 28 bars, scaled so the tallest day or the usual-day line sits below the top. */
export function chartBars(
  s: AppUsageSummary,
  minShare = 0.03,
): { bars: Bar[]; avg: number | null; max: number } {
  const peak = Math.max(1, s.usualSchoolDay ?? 0, ...s.days.map((d) => d.people ?? 0));
  const max = Math.ceil((peak * 1.2) / 10) * 10;
  const bars = s.days.map((d) => {
    const v = d.people ?? 0;
    return {
      day: d.day,
      people: d.people,
      before: d.before,
      off: d.off,
      h: v ? Math.max(minShare, v / max) : 0,
      aria: `${dayTitle(d.day, s.today)}: ${d.people === null ? 'not counted' : plural(v, 'person', 'people')}`,
    };
  });
  const avg = isFirstDay(s) || s.usualSchoolDay === null ? null : s.usualSchoolDay / max;
  return { bars, avg, max };
}

/** The chart's scale: round grid lines (0, 500, 1,000) and a top just above the tallest bar. */
export function axisOf(peak: number): { top: number; ticks: number[] } {
  const raw = Math.max(1, peak) / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].find((m) => m * pow >= raw)! * pow);
  const top = Math.max(1, peak) * 1.06;
  return { top, ticks: Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step) };
}

/** "Today, Sun 13 Dec" and "286 people" for the picked bar. */
export function barLabel(b: Bar, today: string): { title: string; value: string } {
  const value =
    b.people === null || (b.people === 0 && b.day > today)
      ? 'not counted yet'
      : `${plural(b.people, 'person', 'people')}${b.off ? ', school closed' : ''}${b.before === null ? '' : ` · ${b.before} the week before`}`;
  return { title: dayTitle(b.day, today), value };
}

/** The person view's coloured box. */
export function statusBox(status: AppVersionStatus): { title: string; body: string } {
  switch (status) {
    case 'cantOpen':
      return {
        title: "Can't open the app",
        body: 'Their phone has a version that is too old. They need to reinstall from the download link.',
      };
    case 'updateWaiting':
      return {
        title: 'Update waiting',
        body: 'The app asks them to update next time they open it.',
      };
    case 'upToDate':
      return { title: 'Up to date', body: 'Their phone is on the newest version.' };
    default:
      return {
        title: 'Version not known yet',
        body: 'Shows once they open the new app.',
      };
  }
}

/** The person view's facts: Phone, App version, Last used, Also uses. */
export function personFacts(p: AppUsagePerson, today: string): { l: string; v: string }[] {
  const phone = p.phone ?? p.os ?? 'Not known';
  const version = p.build ? `Build ${p.build}` : 'Not known yet';
  const web = p.usedWebToday
    ? 'The website, today'
    : p.lastWebDay
      ? `The website, ${daysBetween(p.lastWebDay, today) === 1 ? 'yesterday' : shortDate(p.lastWebDay)}`
      : 'Only the app';
  return [
    { l: 'Phone', v: phone },
    { l: 'App version', v: version },
    { l: 'Last used', v: lastUsed(p.lastSeenAt, today) },
    { l: 'Also uses', v: web },
  ];
}
