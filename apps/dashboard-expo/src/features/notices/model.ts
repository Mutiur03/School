/**
 * Notices helpers: search and chips, month groups, date tiles, who-sees-it labels, scheduled and
 * unread checks, the writer's checks and the text-message cost. Pure, so tests cover them.
 */
import type { Notice, NoticeInput, NoticeSms } from '@/lib/api';
import { plural } from '@/features/admin/errors';
import { formatDay } from '@/features/holidays/model';

/** Classes the school runs (same as SMS bulk messages). */
export const NOTICE_CLASSES = [6, 7, 8, 9, 10] as const;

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

const classList = (classes: readonly number[]) =>
  classes.length === 0
    ? ''
    : classes.length === 1
      ? `Class ${classes[0]}`
      : `Classes ${[...classes].sort((a, b) => a - b).join(', ')}`;

/** Who sees it: "Everyone", "Teachers", "Class 6", "Teachers and Classes 6, 7". */
export function audienceLabel(
  n: Pick<Notice, 'is_public' | 'for_teachers' | 'for_classes'>,
): string {
  if (n.is_public) return 'Everyone';
  const parts = [n.for_teachers ? 'Teachers' : '', classList(n.for_classes)].filter(Boolean);
  return parts.join(' and ') || 'Only admins';
}

/** "Texted 412 guardians · Classes 6, 7 · 3 failed". */
export function smsLine(sms: NoticeSms | null): string {
  if (!sms) return '';
  const sections = sms.sections.length ? ` (section ${sms.sections.join(', ')})` : '';
  return [
    `Texted ${plural(sms.sent, 'guardian')}`,
    classList(sms.classes) + sections,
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
  /** 'now' or 'later' (then `created_at` is the day). */
  when: 'now' | 'later';
  /** A PDF is (or will be) attached: a new file, or the current one when editing. */
  hasPdf: boolean;
  textOn: boolean;
  textClasses: number[];
  /** Empty = every section. */
  textSections: string[];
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
    is_public: n.is_public,
    for_teachers: n.for_teachers,
    for_classes: [...n.for_classes],
    hasPdf: hasPdf(n),
  };
}

/** A short text from the title and message, ready to edit (kept under one GSM SMS). */
export function suggestSms(title: string, body: string, school = ''): string {
  const head = school ? `${school}: ` : '';
  const text = `${head}${title.trim()}${body.trim() ? `. ${body.trim()}` : ''}`;
  return text.length > 160 ? `${text.slice(0, 157).trimEnd()}...` : text;
}

export type DraftErrors = Partial<
  Record<'title' | 'content' | 'audience' | 'date' | 'text', string>
>;

export function draftErrors(d: NoticeDraft, today: string): DraftErrors {
  const e: DraftErrors = {};
  if (!d.title.trim()) e.title = 'Add a title';
  else if (d.title.trim().length > 255) e.title = 'Keep the title under 255 characters';
  if (!d.body.trim() && !d.hasPdf) e.content = 'Add a message or a PDF';
  if (!d.is_public && !d.for_teachers && d.for_classes.length === 0) {
    e.audience = 'Pick teachers or at least one class';
  }
  if (d.when === 'later' && !(d.created_at && d.created_at > today)) {
    e.date = 'Pick a day after today';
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

/** Sections that exist in the picked classes, A→Z. */
export function sectionsFor(count: Breakdown | undefined, classes: readonly number[]): string[] {
  if (!count) return [];
  return [
    ...new Set(count.sectionBreakdown.filter((s) => classes.includes(s.cls)).map((s) => s.section)),
  ].sort();
}

/** Guardians with a phone (and students without one) in the picked classes and sections. */
export function textRecipients(
  count: Breakdown | undefined,
  classes: readonly number[],
  sections: readonly string[],
): { withPhone: number; total: number } {
  if (!count) return { withPhone: 0, total: 0 };
  const rows = sections.length
    ? count.sectionBreakdown.filter((s) => classes.includes(s.cls) && sections.includes(s.section))
    : count.classBreakdown.filter((c) => classes.includes(c.cls));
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
