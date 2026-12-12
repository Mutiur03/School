/**
 * Notices helpers: search and chips, month groups, date tiles, who-sees-it labels, scheduled and
 * unread checks, the writer's checks and the text-message cost. Pure, so tests cover them.
 */
import { calculateSMSCount, className } from '@school/shared-schemas';
import {
  isApiError,
  type ClassSection,
  type Notice,
  type NoticeInput,
  type NoticeRecipient,
  type NoticeSms,
} from '@/lib/api';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { formatDay } from '@/features/holidays/model';

/** "Class 6", or just the name for pre-primary ("Play", "KG"). */
export const classText = (cls: number) => (cls < 1 ? className(cls) : `Class ${cls}`);

const shortClass = (cls: number) => (cls < 1 ? className(cls) : String(cls));

/** Unread dots stop after this many days, so a new phone does not light up a year of notices. */
export const UNREAD_DAYS = 30;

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
const pad = (n: number) => String(n).padStart(2, '0');

const time = (n: Pick<Notice, 'created_at'>) => {
  const t = Date.parse(n.created_at);
  return Number.isNaN(t) ? 0 : t;
};

/** The publish day in this device's time (`YYYY-MM-DD`). */
export function noticeDay(n: Pick<Notice, 'created_at'>): string {
  const t = Date.parse(n.created_at);
  if (Number.isNaN(t)) return n.created_at.slice(0, 10);
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const isScheduled = (n: Pick<Notice, 'created_at'>, now = Date.now()) => time(n) > now;

export const hasPdf = (n: Pick<Notice, 'file' | 'download_url'>) => !!(n.file ?? n.download_url);

/** Big day number and short month for the row's date tile. */
export function dateTile(n: Pick<Notice, 'created_at'>) {
  const [y, m, d] = noticeDay(n).split('-');
  return { day: String(Number(d) || ''), month: (MONTHS[Number(m) - 1] ?? '').slice(0, 3), y };
}

/** "Monday, 28 December" style, for the scheduled line. */
export function longDay(n: Pick<Notice, 'created_at'>) {
  const t = Date.parse(n.created_at);
  if (Number.isNaN(t)) return formatDay(noticeDay(n));
  const d = new Date(t);
  const wd = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return `${wd[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** Time of day a scheduled notice starts with (`HH:MM`, this device's clock) until one is picked. */
export const DEFAULT_NOTICE_TIME = '08:00';

/** "08:00" → "8:00 AM". */
export function timeLabel(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** The publish time of day (`HH:MM`) on this device's clock. */
export function clockTime(n: Pick<Notice, 'created_at'>): string {
  const t = Date.parse(n.created_at);
  if (Number.isNaN(t)) return DEFAULT_NOTICE_TIME;
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "Monday, 28 December, 8:00 AM", for the scheduled line. */
export const longWhen = (n: Pick<Notice, 'created_at'>) =>
  `${longDay(n)}, ${timeLabel(clockTime(n))}`;

/** `all` is every class the school runs: picking them all reads "all classes", not the whole list. */
const classList = (classes: readonly number[], all?: readonly number[]) =>
  classes.length === 0
    ? ''
    : all && all.length > 1 && all.every((c) => classes.includes(c))
      ? 'all classes'
      : classes.length === 1
        ? classText(classes[0]!)
        : `Classes ${[...classes]
            .sort((a, b) => a - b)
            .map(shortClass)
            .join(', ')}`;

/** Who sees it: "Everyone", "Teachers", "Class 6", "Teachers and Classes 6, 7". */
export function audienceLabel(
  n: Pick<Notice, 'is_public' | 'for_teachers' | 'for_classes'>,
  all?: readonly number[],
): string {
  if (n.is_public) return 'Everyone';
  const parts = [n.for_teachers ? 'Teachers' : '', classList(n.for_classes, all)].filter(Boolean);
  return parts.join(' and ') || 'Only admins';
}

const SENT = new Set(['sent', 'success', 'delivered']);
/** One text's outcome: went out, still waiting, or did not go. */
export const textState = (status: string) =>
  SENT.has(status) ? 'sent' : status === 'pending' ? 'pending' : 'failed';

/**
 * What was already texted: `class:section` for each text that went out (or waits), `class:*` for
 * a whole class from the notice's last send (older sends have no per-student list).
 */
export function textedKeys(rows: readonly NoticeRecipient[], sms: NoticeSms | null): Set<string> {
  const keys = new Set<string>();
  for (const r of rows) {
    if (textState(r.status) !== 'failed' && r.class != null && r.section) {
      keys.add(`${r.class}:${r.section}`);
    }
  }
  if (sms && sms.sent > 0) {
    for (const c of sms.classes) {
      const own = sms.sections.filter((s) => s.class === c);
      if (own.length) own.forEach((s) => keys.add(`${c}:${s.section}`));
      else keys.add(`${c}:*`);
    }
  }
  return keys;
}

export const sectionTexted = (keys: ReadonlySet<string>, cls: number, section: string) =>
  keys.has(`${cls}:*`) || keys.has(`${cls}:${section}`);

/** Whether a class was texted in full, in part (some sections) or not at all. */
export function classTexted(
  keys: ReadonlySet<string>,
  cls: number,
  sections: readonly string[],
): 'all' | 'some' | 'none' {
  if (keys.has(`${cls}:*`)) return 'all';
  const done = sections.length
    ? sections.filter((s) => keys.has(`${cls}:${s}`)).length
    : [...keys].filter((k) => k.startsWith(`${cls}:`)).length;
  if (!done) return 'none';
  return !sections.length || done === sections.length ? 'all' : 'some';
}

/** "Class 7 · Section A · Roll 12", whatever of it is known. */
export function recipientWhere(r: Pick<NoticeRecipient, 'class' | 'section' | 'roll'>): string {
  return [
    r.class != null ? classText(r.class) : '',
    r.section ? `Section ${r.section}` : '',
    r.roll != null ? `Roll ${r.roll}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** "Texted 412 guardians · Classes 6, 7 · 3 failed". */
export function smsLine(sms: NoticeSms | null, all?: readonly number[]): string {
  if (!sms) return '';
  const sections = sms.sections.length ? ` (${sectionTags(sms.sections)})` : '';
  return [
    `Texted ${plural(sms.sent, 'guardian')}`,
    classList(sms.classes, all) + sections,
    sms.failed ? `${sms.failed} failed` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export type NoticeChip = 'all' | 'month' | 'scheduled' | 'unread';

export const chipsFor = (admin: boolean): { id: NoticeChip; label: string }[] =>
  admin
    ? [
        { id: 'all', label: 'All' },
        { id: 'month', label: 'This month' },
        { id: 'scheduled', label: 'Scheduled' },
      ]
    : [
        { id: 'all', label: 'All' },
        { id: 'unread', label: 'Unread' },
        { id: 'month', label: 'This month' },
      ];

/** Search title and message; then the chip. Newest first, scheduled ones on top. */
export function filterNotices(
  list: readonly Notice[],
  query: string,
  chip: NoticeChip = 'all',
  ctx: { unread?: ReadonlySet<number>; now?: number } = {},
): Notice[] {
  const q = query.trim().toLowerCase();
  const now = ctx.now ?? Date.now();
  const month = noticeDay({ created_at: new Date(now).toISOString() }).slice(0, 7);
  return list
    .filter(
      (n) => !q || n.title.toLowerCase().includes(q) || (n.body ?? '').toLowerCase().includes(q),
    )
    .filter((n) =>
      chip === 'scheduled'
        ? isScheduled(n, now)
        : chip === 'month'
          ? noticeDay(n).slice(0, 7) === month && !isScheduled(n, now)
          : chip === 'unread'
            ? !!ctx.unread?.has(n.id)
            : true,
    )
    .sort((a, b) => time(b) - time(a));
}

/** Month groups in list order: "Scheduled" first, then "December 2026", … */
export function groupNotices(list: readonly Notice[], now = Date.now()) {
  const groups: { key: string; label: string; items: Notice[] }[] = [];
  for (const n of list) {
    const key = isScheduled(n, now) ? 'scheduled' : noticeDay(n).slice(0, 7);
    let g = groups.find((x) => x.key === key);
    if (!g) {
      const [y, m] = key.split('-');
      g = {
        key,
        label: key === 'scheduled' ? 'Scheduled' : `${MONTHS[Number(m) - 1] ?? m} ${y}`,
        items: [],
      };
      groups.push(g);
    }
    g.items.push(n);
  }
  return groups;
}

/** Published in the last `UNREAD_DAYS` days and not opened on this device. */
export function unreadIds(
  list: readonly Notice[],
  read: ReadonlySet<number>,
  now = Date.now(),
): Set<number> {
  const since = now - UNREAD_DAYS * 86_400_000;
  return new Set(
    list.filter((n) => !read.has(n.id) && time(n) <= now && time(n) >= since).map((n) => n.id),
  );
}

export function noticeSummary(list: readonly Notice[], now = Date.now()): string {
  const published = list.filter((n) => !isScheduled(n, now));
  const scheduled = list.length - published.length;
  const latest = published.reduce<Notice | null>(
    (max, n) => (!max || time(n) > time(max) ? n : max),
    null,
  );
  return [
    plural(published.length, 'notice'),
    scheduled ? `${scheduled} scheduled` : null,
    latest ? `latest ${formatDay(noticeDay(latest))}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** What the writer holds besides the API fields. */
export interface NoticeDraft extends NoticeInput {
  /** 'now' or 'later' (then `created_at` is the day and `time` the time of day). */
  when: 'now' | 'later';
  time: string;
  /** A PDF is (or will be) attached: a new file, or the current one when editing. */
  hasPdf: boolean;
  textOn: boolean;
  textClasses: number[];
  /** Only these sections of a class; a class with none listed goes to every section. */
  textSections: ClassSection[];
  textMessage: string;
}

export const emptyDraft = (): NoticeDraft => ({
  title: '',
  body: '',
  created_at: '',
  is_public: true,
  for_teachers: false,
  for_classes: [],
  when: 'now',
  time: DEFAULT_NOTICE_TIME,
  hasPdf: false,
  textOn: false,
  textClasses: [],
  textSections: [],
  textMessage: '',
});

export function draftFrom(n: Notice, now = Date.now()): NoticeDraft {
  return {
    ...emptyDraft(),
    title: n.title,
    body: n.body ?? '',
    created_at: isScheduled(n, now) ? noticeDay(n) : '',
    when: isScheduled(n, now) ? 'later' : 'now',
    time: isScheduled(n, now) ? clockTime(n) : DEFAULT_NOTICE_TIME,
    is_public: n.is_public,
    for_teachers: n.for_teachers,
    for_classes: [...n.for_classes],
    hasPdf: hasPdf(n),
  };
}

/**
 * A short text from the title and message, ready to edit. Kept to one SMS in whatever
 * script it is in (160 characters in English, 70 in Bangla), cut at a word where it can.
 */
export function suggestSms(title: string, body: string): string {
  const full = `${title.trim()}${body.trim() ? `. ${body.trim()}` : ''}`;
  if (calculateSMSCount(full).count <= 1) return full;
  for (let end = Math.min(full.length, 160) - 3; end > 0; end--) {
    const cut = full.slice(0, end);
    const space = cut.lastIndexOf(' ');
    const text = `${(space > 10 ? cut.slice(0, space) : cut).trimEnd()}...`;
    if (calculateSMSCount(text).count <= 1) return text;
  }
  return full.slice(0, 70);
}

/** True when the request may have reached the server (offline or timed out mid-send). */
export const textOutcomeUnknown = (e: unknown) => isApiError(e) && e.isTransport;

/** Toast for texts that failed after the notice was saved. */
export const textFailure = (e: unknown, fallback: string) =>
  textOutcomeUnknown(e)
    ? "Couldn't confirm the texts. Check the notice's Texted line before sending again."
    : mutationErrorMessage(e, fallback);

export type DraftErrors = Partial<
  Record<'title' | 'content' | 'audience' | 'date' | 'text', string>
>;

/** When a scheduled draft goes out, as an ISO time ('' when it goes out now). */
export function publishAt(d: Pick<NoticeDraft, 'when' | 'created_at' | 'time'>): string {
  if (d.when !== 'later' || !d.created_at) return '';
  const t = new Date(`${d.created_at}T${d.time}:00`).getTime();
  return Number.isNaN(t) ? '' : new Date(t).toISOString();
}

export function draftErrors(d: NoticeDraft, now = Date.now()): DraftErrors {
  const e: DraftErrors = {};
  if (!d.title.trim()) e.title = 'Add a title';
  else if (d.title.trim().length > 255) e.title = 'Keep the title under 255 characters';
  if (!d.body.trim() && !d.hasPdf) e.content = 'Add a message or a PDF';
  if (!d.is_public && !d.for_teachers && d.for_classes.length === 0) {
    e.audience = 'Pick teachers or at least one class';
  }
  if (d.when === 'later' && !(d.created_at && Date.parse(publishAt(d)) > now)) {
    e.date = 'Pick a day and time in the future';
  }
  if (d.textOn && d.when === 'now') {
    if (d.textClasses.length === 0) e.text = 'Pick at least one class to text';
    else if (!d.textMessage.trim()) e.text = 'Write the text message';
  }
  return e;
}

/** Texts go out only with a notice published now. */
export const sendsTexts = (d: NoticeDraft) =>
  d.textOn && d.when === 'now' && d.textClasses.length > 0 && !!d.textMessage.trim();

type Counter = (text: string) => { count: number; encoding: 'GSM-7' | 'Unicode'; length: number };

/** "45 of 160 characters · 1 SMS" (Unicode: 70 / 67 per part, GSM: 160 / 153). */
export function smsCounterLine(text: string, counter: Counter): string {
  const { count, encoding, length } = counter(text);
  const single = encoding === 'GSM-7' ? 160 : 70;
  const part = encoding === 'GSM-7' ? 153 : 67;
  const limit = count <= 1 ? single : count * part;
  const lang = encoding === 'GSM-7' ? '' : ' · Bangla or symbols use shorter texts';
  return `${length} of ${limit} characters · ${plural(Math.max(count, 1), 'SMS', 'SMS')}${lang}`;
}

type Breakdown = {
  classBreakdown: { cls: number; total: number; withPhone: number }[];
  sectionBreakdown: { cls: number; section: string; total: number; withPhone: number }[];
};

/** Sections of one class that have students, A→Z. */
export function sectionsFor(count: Breakdown | undefined, cls: number): string[] {
  if (!count) return [];
  return count.sectionBreakdown
    .filter((s) => s.cls === cls && s.section)
    .map((s) => s.section)
    .sort();
}

/** "7A, 9B" for a list of picked sections. */
export const sectionTags = (sections: readonly ClassSection[]) =>
  sections.map((s) => `${s.class}${s.section}`).join(', ');

/** Guardians with a phone (and students without one) in the picked classes and sections. */
export function textRecipients(
  count: Breakdown | undefined,
  classes: readonly number[],
  sections: readonly ClassSection[],
): { withPhone: number; total: number } {
  if (!count) return { withPhone: 0, total: 0 };
  const picked = (cls: number) => sections.filter((s) => s.class === cls).map((s) => s.section);
  const rows = classes.flatMap((cls) =>
    picked(cls).length
      ? count.sectionBreakdown.filter((s) => s.cls === cls && picked(cls).includes(s.section))
      : count.classBreakdown.filter((c) => c.cls === cls),
  );
  return rows.reduce(
    (acc, r) => ({ withPhone: acc.withPhone + r.withPhone, total: acc.total + r.total }),
    { withPhone: 0, total: 0 },
  );
}

/** "Class 6 · 120 guardians" for a class chip. */
export const classPhones = (count: Breakdown | undefined, cls: number) =>
  count?.classBreakdown.find((c) => c.cls === cls)?.withPhone ?? 0;

/** "412 guardians · 412 credits · 3,880 left" under the text box. */
export function costLine(guardians: number, credits: number, balance: number | null): string {
  return [
    plural(guardians, 'guardian'),
    plural(credits, 'credit'),
    balance == null ? null : `${balance.toLocaleString()} left`,
  ]
    .filter(Boolean)
    .join(' · ');
}
