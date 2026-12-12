/**
 * Pure helpers for the SMS Overview and Sent tabs: the credits-used chart, how long the balance
 * lasts, send summaries and top-up requests. No React, so the tests import it directly.
 */
import type { SmsSend, SmsSendCounts, SmsTopupStatus, SmsUsageDay } from '@/lib/api';

export type UsageRange = 7 | 30 | 90;
export const USAGE_RANGES: readonly UsageRange[] = [7, 30, 90];

/**
 * Weekly off days (0 = Sunday … 6 = Saturday). Friday until the school's own off-day setting
 * reaches the app; a day off that still has texts is shown anyway.
 */
export const DEFAULT_OFF_DAYS: readonly number[] = [5];

/**
 * Price of one text for a top-up request, in taka. Left empty until the platform sets one, and
 * the sheet then says the price is confirmed with the request.
 */
export const SMS_PRICE_PER_TEXT: number | null = null;

export const SMS_TOPUP_MIN = 100;
export const SMS_TOPUP_MAX = 100_000;
export const TOPUP_PRESETS = [500, 1000, 2000, 5000] as const;

/** Below this many texts the balance reads as low, whatever the usual rate. */
export const LOW_BALANCE = 200;

export interface UsageBar {
  /** First date of the bar (a day, or the Saturday a week starts on). */
  key: string;
  /** Under the bar: "12/11", "Today", "This week". */
  label: string;
  /** Read out when the bar is tapped: "Thu 12 Nov", "Week of 7 Nov". */
  long: string;
  attendance: number;
  notices: number;
  other: number;
  total: number;
}

export interface UsageModel {
  bars: UsageBar[];
  /** Top of the y axis. */
  max: number;
  /** Axis labels top to bottom: max, half, 0. */
  ticks: [number, number, number];
  /** Average per bar (per school day, or per week on the 90-day view). */
  avg: number;
  total: number;
  /** Bars that get an x label; the last bar always does. */
  labelled: Set<number>;
  unit: 'day' | 'week';
}

const NICE_MAX = [10, 20, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000];

export function niceMax(v: number): number {
  if (!(v > 0)) return NICE_MAX[0]!;
  return NICE_MAX.find((n) => n >= v) ?? Math.ceil(v / 5000) * 5000;
}

const DAY_MS = 86_400_000;
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const ymdToMs = (ymd: string) => Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`);
const msToYmd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekday = (ymd: string) => new Date(ymdToMs(ymd)).getUTCDay();
const dm = (ymd: string) => `${Number(ymd.slice(8, 10))}/${Number(ymd.slice(5, 7))}`;
const dMon = (ymd: string) => `${Number(ymd.slice(8, 10))} ${MONTH[Number(ymd.slice(5, 7)) - 1]}`;

/** The Saturday that starts a school week in Bangladesh (Saturday to Thursday). */
export function weekStart(ymd: string): string {
  const back = (weekday(ymd) + 1) % 7;
  return msToYmd(ymdToMs(ymd) - back * DAY_MS);
}

function labelIndexes(n: number, step: number): Set<number> {
  const out = new Set<number>();
  for (let i = n - 1; i >= 0; i -= step) out.add(i);
  return out;
}

/**
 * The chart for one range. `days` is the server's per-day usage, oldest first or not, ending on
 * `today` (YYYY-MM-DD, the school's day). Off days with no texts are left out so the bars don't
 * show a gap every week.
 */
export function usageModel(
  days: readonly SmsUsageDay[],
  range: UsageRange,
  today: string,
  offDays: readonly number[] = DEFAULT_OFF_DAYS,
): UsageModel {
  const from = msToYmd(ymdToMs(today) - (range - 1) * DAY_MS);
  const byDate = new Map(days.map((d) => [d.date.slice(0, 10), d]));
  const school: UsageBar[] = [];
  for (let ms = ymdToMs(from); ms <= ymdToMs(today); ms += DAY_MS) {
    const date = msToYmd(ms);
    const d = byDate.get(date);
    const total = d ? d.attendance + d.notices + d.other : 0;
    if (offDays.includes(weekday(date)) && total === 0) continue;
    school.push({
      key: date,
      label: date === today ? 'Today' : dm(date),
      long: `${WEEKDAY[weekday(date)]} ${dMon(date)}`,
      attendance: d?.attendance ?? 0,
      notices: d?.notices ?? 0,
      other: d?.other ?? 0,
      total,
    });
  }

  let bars = school;
  let unit: UsageModel['unit'] = 'day';
  if (range === 90) {
    unit = 'week';
    const weeks = new Map<string, UsageBar>();
    const thisWeek = weekStart(today);
    for (const b of school) {
      const k = weekStart(b.key);
      const w = weeks.get(k) ?? {
        key: k,
        label: k === thisWeek ? 'This week' : dm(k),
        long: `Week of ${dMon(k)}`,
        attendance: 0,
        notices: 0,
        other: 0,
        total: 0,
      };
      w.attendance += b.attendance;
      w.notices += b.notices;
      w.other += b.other;
      w.total += b.total;
      weeks.set(k, w);
    }
    bars = [...weeks.values()].sort((a, b) => a.key.localeCompare(b.key));
  }

  const total = bars.reduce((s, b) => s + b.total, 0);
  const avg = bars.length ? total / bars.length : 0;
  const max = niceMax(Math.max(0, ...bars.map((b) => b.total)));
  const step = range === 7 ? 1 : range === 30 ? 8 : 4;
  return {
    bars,
    max,
    ticks: [max, max / 2, 0],
    avg,
    total,
    labelled: labelIndexes(bars.length, step),
    unit,
  };
}

/** Texts used on an average school day over the last 30 days (0 when nothing was sent). */
export function usualPerSchoolDay(
  days: readonly SmsUsageDay[],
  today: string,
  offDays: readonly number[] = DEFAULT_OFF_DAYS,
): number {
  return usageModel(days, 30, today, offDays).avg;
}

export type BalanceTone = 'ok' | 'low' | 'empty' | 'unknown';

export interface BalanceState {
  tone: BalanceTone;
  /** Whole school days the balance lasts at the usual rate, or null when it can't be told. */
  daysLeft: number | null;
  line: string;
}

export function balanceState(balance: number | null, perDay: number): BalanceState {
  if (balance == null) {
    return { tone: 'unknown', daysLeft: null, line: "The balance couldn't be read just now." };
  }
  if (balance <= 0) {
    return {
      tone: 'empty',
      daysLeft: 0,
      line: 'No texts left. Absent alerts stop until more are added.',
    };
  }
  const daysLeft = perDay > 0 ? Math.floor(balance / perDay) : null;
  const low = balance < LOW_BALANCE || (daysLeft != null && daysLeft < 10);
  if (daysLeft == null) {
    return { tone: low ? 'low' : 'ok', daysLeft, line: 'No texts used in the last 30 days.' };
  }
  const days = `${daysLeft} school day${daysLeft === 1 ? '' : 's'}`;
  return {
    tone: low ? 'low' : 'ok',
    daysLeft,
    line: low
      ? `Running low: about ${days} left at your usual rate.`
      : `About ${days} left at your usual rate.`,
  };
}

export type SendTone = 'failed' | 'pending' | 'sent';

export const sendTone = (c: SmsSendCounts): SendTone =>
  c.failed > 0 ? 'failed' : c.pending > 0 ? 'pending' : 'sent';

/** "38 of 40 sent, 2 failed" / "40 sent" / "12 of 40 sent, 28 waiting". */
export function sendSummary(c: SmsSendCounts): string {
  if (c.total === 0) return 'No texts';
  const parts = [c.sent === c.total ? `${c.sent} sent` : `${c.sent} of ${c.total} sent`];
  if (c.failed) parts.push(`${c.failed} failed`);
  if (c.pending) parts.push(`${c.pending} waiting`);
  return parts.join(', ');
}

/** Credits line under a send: "64 credits". */
export const creditsLine = (texts: number) =>
  `${texts.toLocaleString()} credit${texts === 1 ? '' : 's'}`;

export const SEND_CATEGORY_LABELS = {
  all: 'All',
  attendance: 'Attendance',
  bulk: 'Messages',
  test: 'Tests',
} as const;

export const TOPUP_STATUS_LABELS: Record<SmsTopupStatus, string> = {
  pending: 'Waiting',
  approved: 'Added',
  declined: 'Declined',
};

/** Whole number of texts between the limits, or the error to show under the field. */
export function topupAmount(raw: string): { amount: number | null; error?: string } {
  const t = raw.replace(/[,\s]/g, '');
  if (!t) return { amount: null, error: 'Enter how many texts.' };
  if (!/^\d+$/.test(t)) return { amount: null, error: 'Enter a whole number.' };
  const n = Number(t);
  if (n < SMS_TOPUP_MIN) return { amount: null, error: `Ask for at least ${SMS_TOPUP_MIN}.` };
  if (n > SMS_TOPUP_MAX) {
    return { amount: null, error: `Ask for ${SMS_TOPUP_MAX.toLocaleString()} or fewer.` };
  }
  return { amount: n };
}

export function priceLine(amount: number | null, price: number | null = SMS_PRICE_PER_TEXT) {
  if (price == null) return 'The platform confirms the price when it adds the texts.';
  if (amount == null) return `৳${price} per text.`;
  return `About ৳${Math.round(amount * price).toLocaleString()} at ৳${price} per text.`;
}

/** "Today, 9:42 AM", "Yesterday, 4:10 PM", "10/12/2026": in the device's time zone. */
export function sentAtLabel(iso: string, now: Date = new Date()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '—';
  const d = new Date(t);
  const dayKey = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const h = d.getHours();
  const time = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  if (dayKey(d) === dayKey(now)) return `Today, ${time}`;
  if (dayKey(d) === dayKey(yesterday)) return `Yesterday, ${time}`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/** Who sent it, for the detail line: "Sent by Rina", or "Sent automatically". */
export const sentByLine = (name: string | null, role: string | null) =>
  !role || role === 'system' || !name ? 'Sent automatically' : `Sent by ${name}`;

// ─── Mockup look: balance card, send pills, day headings ─────────────────────

/** What the balance card says: its title, the pill on the right, and whether it turns red. */
export function balanceCardModel(
  state: BalanceState,
  selfHosted: boolean,
): { title: string; pill: string; alert: boolean; warn: boolean } {
  if (state.tone === 'empty')
    return { title: 'No texts left', pill: 'Empty', alert: true, warn: true };
  if (state.tone === 'low') return { title: 'Balance low', pill: 'Low', alert: true, warn: true };
  return {
    title: 'Balance',
    pill: selfHosted ? 'Own account' : 'Shared account',
    alert: false,
    warn: false,
  };
}

/** The status pill on a send: "Sending · 24 of 36", "2 failed · 38 sent", "All 40 sent". */
export function sendPill(c: SmsSendCounts): { label: string; tone: SendTone } {
  if (c.pending > 0) return { label: `Sending · ${c.sent} of ${c.total}`, tone: 'pending' };
  if (c.failed > 0) return { label: `${c.failed} failed · ${c.sent} sent`, tone: 'failed' };
  return { label: c.total === 1 ? 'Sent' : `All ${c.total} sent`, tone: 'sent' };
}

/** The grey line under a send's title: where it came from and who sent it. */
export function sendSub(s: Pick<SmsSend, 'category' | 'sent_by_name' | 'sent_by_role'>): string {
  const from = { attendance: 'From attendance', bulk: 'Message to classes', test: 'Test text' }[
    s.category
  ];
  const auto = !s.sent_by_role || s.sent_by_role === 'system' || !s.sent_by_name;
  return `${from} · ${auto ? 'sent automatically' : `by ${s.sent_by_name}`}`;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const ymdLocal = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** "TODAY", "YESTERDAY" or "THU 10 DEC" for the heading above a day's sends. */
export function dayHeading(iso: string, now: Date = new Date()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t);
  const today = ymdLocal(now);
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (ymdLocal(d) === today) return 'TODAY';
  if (ymdLocal(d) === ymdLocal(y)) return 'YESTERDAY';
  return `${SHORT_DAYS[d.getDay()]} ${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`.toUpperCase();
}

/** Sends with a heading on the first send of each day (lists come newest first). */
export function groupByDay<T extends { created_at: string }>(
  items: readonly T[],
  now: Date = new Date(),
): { day: string | null; item: T }[] {
  let last: string | null = null;
  return items.map((item) => {
    const d = dayHeading(item.created_at, now);
    const day = d !== last ? d : null;
    last = d;
    return { day, item };
  });
}

/** "5 sends · 299 texts · 12 failed · 479 credits" for the sends on screen. */
export function sendsSummary(items: readonly Pick<SmsSend, 'counts'>[]): string {
  const sum = (k: keyof SmsSendCounts) => items.reduce((s, x) => s + x.counts[k], 0);
  const n = items.length;
  return [
    `${n} send${n === 1 ? '' : 's'}`,
    `${sum('total').toLocaleString()} texts`,
    `${sum('failed').toLocaleString()} failed`,
    creditsLine(sum('texts')),
  ].join(' · ');
}

/** "Bangla" when the text has Bangla letters, else "English". */
export const textLanguage = (text: string) => (/[ঀ-৿]/.test(text) ? 'Bangla' : 'English');

/** "9:42 AM" in the device's time zone, for rows under a day heading. */
export function timeLabel(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t);
  const h = d.getHours();
  return `${h % 12 || 12}:${pad2(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

/** The day before a YYYY-MM-DD date, for the Yesterday filter. */
export function dayBefore(ymd: string): string {
  const [y = 0, m = 1, d = 1] = ymd.split('-').map(Number);
  return ymdLocal(new Date(y, m - 1, d - 1));
}

/** "Lalbagh Pilot High School" → "LP", for a school's round avatar. */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /^[\p{L}\p{N}]/u.test(w))
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('') || '?';
