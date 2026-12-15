/**
 * Pure helpers behind the admin home (app/(dashboard)/index.tsx): the greeting, the "Needs you
 * today" rows, the four KPIs, the 7-day bars and the "Coming up" list. Inputs are the parsed API
 * payloads; every function is free of React so it can be unit tested.
 */
import type {
  AttendancePoint,
  DashboardAttention,
  DashboardOverview,
  SmsBalance,
  SmsSettings,
  Subscription,
} from '@/lib/api';
import type { SchoolClass } from '@school/shared-schemas';
import { examStatus } from '@/lib/api/dashboard';
import { formatMoney, type Paisa } from '@/lib/money/money';
import type { NavHref } from '@/navigation/nav-items';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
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
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** SMS credits under this count show as "SMS balance low". */
export const LOW_SMS_BALANCE = 200;
/** A subscription ending within this many days shows in "Needs you today". */
export const SUBSCRIPTION_WARN_DAYS = 7;

export function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** "Saturday, 12 December". */
export const dateLine = (now: Date) =>
  `${WEEKDAYS[now.getDay()]}, ${now.getDate()} ${MONTHS_LONG[now.getMonth()]}`;

/** Day and short month of a YYYY-MM-DD (or ISO) date: { mon: 'DEC', dd: '16', short: '16 Dec' }. */
export function dayParts(date: string) {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return { mon: '', dd: '', short: date };
  const mon = MONTHS[m - 1] ?? '';
  return { mon: mon.toUpperCase(), dd: String(d).padStart(2, '0'), short: `${d} ${mon}` };
}

/** ৳42,500 (whole taka) or ৳42,500.50. */
export const taka = (p: Paisa) => `৳${formatMoney(p).replace(/\.00$/, '')}`;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export type NeedTone = 'amber' | 'red' | 'purple';
export interface Need {
  key: 'attendance' | 'sms' | 'subscription' | 'gallery';
  title: string;
  sub: string;
  count: string;
  tone: NeedTone;
  href: NavHref;
}

/** "Needs you today": each row shows only when there is something to act on. */
export function buildNeeds({
  attention,
  sms,
  billing,
}: {
  attention?: DashboardAttention | null;
  sms?: SmsBalance | null;
  billing?: Subscription | null;
}): Need[] {
  const out: Need[] = [];
  const a = attention?.attendance;
  if (attention && !attention.holiday && !attention.weeklyOff && a && a.missing.length > 0) {
    out.push({
      key: 'attendance',
      title: 'Attendance not taken',
      sub: `${a.marked} of ${plural(a.classes, 'class', 'classes')} done`,
      count: String(a.missing.length),
      tone: 'amber',
      href: '/attendance',
    });
  }
  if (sms && !sms.selfHosted && sms.estimatedSms != null && sms.estimatedSms < LOW_SMS_BALANCE) {
    out.push({
      key: 'sms',
      title: 'SMS balance low',
      sub: sms.estimatedSms <= 0 ? 'Attendance texts will stop' : 'Credits left for texts',
      count: sms.estimatedSms.toLocaleString('en-US'),
      tone: 'red',
      href: '/sms',
    });
  }
  if (billing) {
    if (billing.access_state === 'grace') {
      out.push({
        key: 'subscription',
        title: 'Subscription ended',
        sub: 'Renew to keep the app open',
        count: plural(billing.grace_days_remaining, 'day'),
        tone: 'red',
        href: '/billing',
      });
    } else if (
      billing.access_state === 'active' &&
      billing.status !== 'cancelled' &&
      billing.days_remaining <= SUBSCRIPTION_WARN_DAYS
    ) {
      out.push({
        key: 'subscription',
        title: 'Subscription',
        sub: billing.access_ends_at
          ? `Renew before ${dayParts(billing.access_ends_at).short}`
          : 'Renew soon',
        count: plural(billing.days_remaining, 'day'),
        tone: 'amber',
        href: '/billing',
      });
    }
  }
  if (attention && attention.galleryPending > 0) {
    out.push({
      key: 'gallery',
      title: 'Gallery photos',
      sub: 'Waiting for your review',
      count: String(attention.galleryPending),
      tone: 'purple',
      href: '/gallery/pending',
    });
  }
  return out;
}

const totalOf = (p: AttendancePoint) => p.present + p.absent + p.run_awayed;
const rateOf = (p: AttendancePoint) => {
  const t = totalOf(p);
  return t ? Math.round((p.present / t) * 100) : null;
};

export interface Kpi {
  key: 'attendance' | 'absent' | 'fees' | 'events';
  label: string;
  value: string;
  hint: string;
  href: NavHref;
}

/** Today's KPIs. `today` is YYYY-MM-DD; a series point for it may be missing. */
export function buildKpis({
  series,
  today,
  attention,
  feeToday,
  feeMonth,
  overview,
  nextSchoolDay,
}: {
  series: AttendancePoint[];
  today: string;
  attention?: DashboardAttention | null;
  /** Weekday name of the next school day, for the weekly off hint ("Back on Sunday"). */
  nextSchoolDay?: string | null;
  feeToday?: Paisa | null;
  feeMonth?: Paisa | null;
  overview: DashboardOverview;
}): Kpi[] {
  const point = series.find((p) => p.sort_date === today);
  const total = point ? totalOf(point) : 0;
  const a = attention?.attendance;
  const holiday = attention?.holiday ?? null;
  const weeklyOff = attention?.weeklyOff ?? null;

  let attendance: Pick<Kpi, 'value' | 'hint'>;
  let absent: Pick<Kpi, 'value' | 'hint'>;
  if (holiday && total === 0) {
    attendance = { value: 'Holiday', hint: holiday };
    absent = { value: '—', hint: 'No school today' };
  } else if (weeklyOff && total === 0) {
    attendance = {
      value: 'Weekly off',
      hint: nextSchoolDay ? `Back on ${nextSchoolDay}` : `${weeklyOff} is an off day`,
    };
    absent = { value: '—', hint: 'No school today' };
  } else if (!point || total === 0) {
    attendance = { value: 'Not taken', hint: 'Tap to take attendance' };
    absent = { value: '—', hint: 'Not taken yet' };
  } else {
    const partial = a && a.missing.length > 0;
    attendance = {
      value: `${rateOf(point)}%`,
      hint: partial
        ? `${a.marked} of ${plural(a.classes, 'class', 'classes')} so far`
        : `${point.present.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} present`,
    };
    absent = {
      value: (point.absent + point.run_awayed).toLocaleString('en-US'),
      hint: point.run_awayed ? `${point.run_awayed} ran away` : 'None ran away',
    };
  }

  const nextEvent = overview.events[0];
  return [
    { key: 'attendance', label: 'Attendance', ...attendance, href: '/attendance' },
    { key: 'absent', label: 'Absent', ...absent, href: '/attendance' },
    {
      key: 'fees',
      label: 'Fees today',
      value: feeToday == null ? '—' : taka(feeToday),
      hint: feeMonth == null ? 'Fee overview' : `This month ${taka(feeMonth)}`,
      href: '/fees/overview',
    },
    {
      key: 'events',
      label: 'Events',
      value: String(overview.quickStats.events),
      hint: nextEvent ? `Next on ${dayParts(nextEvent.date).short}` : 'None planned',
      href: '/events',
    },
  ];
}

export interface WeekBar {
  date: string;
  day: string;
  /** Present %, or null when nothing was recorded that day. */
  rate: number | null;
  /** The school was closed (holiday or weekly off) and nothing was recorded: drawn as "Off". */
  off: boolean;
  today: boolean;
  /** Bar height, 0-1 (the off-day placeholder uses its own height). */
  level: number;
}

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Bars for the last `count` points of the series. Heights scale 70-100% so differences show. */
export function weekBars(series: AttendancePoint[], today: string, count = 7): WeekBar[] {
  return series.slice(-count).map((p) => {
    const rate = rateOf(p);
    const [y, m, d] = p.sort_date.split('-').map(Number);
    const wd = y && m && d ? new Date(y, m - 1, d).getDay() : -1;
    return {
      date: p.sort_date,
      day: p.sort_date === today ? 'Today' : (SHORT_DAYS[wd] ?? p.name),
      rate,
      off: rate == null && p.off != null,
      today: p.sort_date === today,
      level: rate == null ? 0 : Math.max(0.12, Math.min(1, (rate - 70) / 30)),
    };
  });
}

export const weekAria = (bars: WeekBar[]) =>
  `Present each day: ${bars
    .map((b) => `${b.day} ${b.off ? 'off' : b.rate == null ? 'no records' : `${b.rate}%`}`)
    .join(', ')}`;

export interface UpcomingItem {
  key: string;
  date: string;
  title: string;
  sub: string;
  chip: string | null;
  href: NavHref;
}

/** Exams not yet finished and upcoming events, soonest first. */
export function upcoming(overview: DashboardOverview, now: Date, limit: number): UpcomingItem[] {
  const exams = overview.examSchedule
    .map((e) => ({ e, status: examStatus(e, now) }))
    .filter((x) => x.status !== 'Completed')
    .map(({ e, status }) => ({
      key: `exam-${e.name}-${e.start_date}`,
      date: e.start_date,
      title: e.name,
      sub: `${dayParts(e.start_date).short} to ${dayParts(e.end_date).short}`,
      chip: status === 'Ongoing' ? 'Ongoing' : null,
      href: '/exams' as NavHref,
    }));
  const events = overview.events.map((e) => ({
    key: `event-${e.id}`,
    date: e.date,
    title: e.title,
    sub: e.location ?? '',
    chip: null,
    href: '/events' as NavHref,
  }));
  return [...exams, ...events]
    .sort((a, b) => a.date.slice(0, 10).localeCompare(b.date.slice(0, 10)))
    .slice(0, limit);
}

export interface SetupStep {
  key: 'classes' | 'teachers' | 'students' | 'sms';
  title: string;
  sub: string;
  done: boolean;
  /** Where the step is done; null when the school can't do it here (the platform admin sets classes). */
  href: NavHref | null;
  /** Query params for href, e.g. the SMS page's Automatic tab. */
  params?: Record<string, string>;
}

/**
 * "Set up your school", shown instead of "Needs you today" while the school has no students yet.
 * `classes` is GET /api/school-classes and `sms` GET /api/sms/settings; either is undefined while
 * loading or when the call failed, and its step then shows as not done.
 */
export function setupSteps(
  overview: DashboardOverview,
  { classes, sms }: { classes?: SchoolClass[] | null; sms?: SmsSettings | null } = {},
): SetupStep[] | null {
  const { students, teachers } = overview.quickStats;
  if (students > 0) return null;
  const classCount = classes?.length ?? 0;
  const sectionCount = (classes ?? []).reduce((n, c) => n + c.sections.length, 0);
  const smsOn = !!sms && sms.is_active && sms.send_to_absent;
  return [
    {
      key: 'classes',
      title: 'Add classes and sections',
      sub:
        classCount > 0
          ? `Done: ${plural(classCount, 'class', 'classes')}${
              sectionCount > 0 ? `, ${plural(sectionCount, 'section')}` : ''
            }`
          : 'Your platform admin sets these up',
      done: classCount > 0,
      href: null,
    },
    {
      key: 'teachers',
      title: 'Add teachers',
      sub:
        teachers > 0 ? `Done: ${plural(teachers, 'teacher')}` : 'Import a list or add one by one',
      done: teachers > 0,
      href: '/teachers',
    },
    {
      key: 'students',
      title: 'Add students',
      sub: 'Import from Excel by class',
      done: false,
      href: '/students',
    },
    {
      key: 'sms',
      title: 'Turn on attendance SMS',
      sub: smsOn ? 'Done: guardians get a text' : 'Text guardians when a child is absent',
      done: smsOn,
      href: '/sms',
      params: { tab: 'automatic' },
    },
  ];
}
