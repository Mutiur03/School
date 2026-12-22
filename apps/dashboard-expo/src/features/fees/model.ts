/**
 * Pure logic behind the fee pages (dashboard/src/pages/Admin/Fees/*). Every amount is integer
 * paisa (src/lib/money/money.ts); the server recomputes what a receipt is worth, so the totals here
 * are only for showing the cashier what will be collected.
 */
import type {
  DueRow,
  FeeHead,
  FeeReceiptInput,
  FeeReceiptItem,
  FeeReceiptListItem,
  FeeWaiver,
  FeeWaiverInput,
} from '@/lib/api/fees';
import {
  addPaisa,
  formatMoney,
  moneyText,
  parseMoneyInput,
  parsePercentInput,
  sumPaisa,
  type Paisa,
} from '@/lib/money/money';

/** Month names by the server's month number; 0 is a one-off fee. */
export const MONTHS = [
  'One-off',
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
] as const;
export const monthLabel = (m: number) => MONTHS[m] ?? String(m);

const MONTHS_LONG = [
  '',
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
] as const;
export const monthName = (m: number) => MONTHS_LONG[m] ?? String(m);

/** "Aug to Oct", "Nov and Dec", "Jan, Mar to May": month numbers as ranges, short or long names. */
export function monthRange(months: readonly number[], long = false): string {
  const name = long ? monthName : monthLabel;
  const sorted = [...new Set(months)].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const m of sorted) {
    const last = runs[runs.length - 1];
    if (last && last[1] === m - 1) last[1] = m;
    else runs.push([m, m]);
  }
  return runs
    .map(([a, b]) => (a === b ? name(a) : `${name(a)} ${b === a + 1 ? 'and' : 'to'} ${name(b)}`))
    .join(', ');
}

/** The web's session list: next year, this year, the two before. */
export const feeYears = (thisYear = new Date().getFullYear()) => [
  thisYear + 1,
  thisYear,
  thisYear - 1,
  thisYear - 2,
];

export const frequencyLabel = (f: FeeHead['frequency']) =>
  f === 'monthly' ? 'Every month' : 'Once';

// ---- Collect fees -------------------------------------------------------------------------

export const dueKey = (r: Pick<DueRow, 'fee_head_id' | 'month'>) => `${r.fee_head_id}:${r.month}`;

export function toggleKey(set: ReadonlySet<string>, k: string): Set<string> {
  const next = new Set(set);
  if (!next.delete(k)) next.add(k);
  return next;
}

/** Keep only picks that are still due after the statement reloads (paid rows drop out). */
export function retainDue(set: ReadonlySet<string>, rows: readonly DueRow[]): Set<string> {
  const due = new Set(rows.filter((r) => r.status === 'due').map(dueKey));
  return new Set([...set].filter((k) => due.has(k)));
}

/** Last month that is due by now: 12 for a past session, 0 (one-off fees only) for a coming one. */
export function dueMonth(year: number, now = new Date()): number {
  const y = now.getFullYear();
  return year < y ? 12 : year > y ? 0 : now.getMonth() + 1;
}

export interface SplitDues {
  /** Unpaid and due by now. */
  now: DueRow[];
  /** Unpaid, for months still to come. */
  later: DueRow[];
  /** Paid or fully waived. */
  settled: DueRow[];
}

const byMonth = (a: DueRow, b: DueRow) => a.month - b.month;

/** The statement in the three groups the page shows, each in month order (one-off fees first). */
export function splitDues(rows: readonly DueRow[], upto: number): SplitDues {
  const due = rows.filter((r) => r.status === 'due').sort(byMonth);
  return {
    now: due.filter((r) => r.month <= upto),
    later: due.filter((r) => r.month > upto),
    settled: rows.filter((r) => r.status !== 'due').sort(byMonth),
  };
}

/** Tick every row of a group, or untick them when all are ticked already. */
export function toggleGroup(set: ReadonlySet<string>, group: readonly DueRow[]): Set<string> {
  const keys = group.map(dueKey);
  const next = new Set(set);
  const all = keys.every((k) => set.has(k));
  for (const k of keys) {
    if (all) next.delete(k);
    else next.add(k);
  }
  return next;
}

/** "16 paid, 2 waived". */
export function settledTitle(rows: readonly DueRow[]): string {
  const paid = rows.filter((r) => r.status === 'paid').length;
  const waived = rows.length - paid;
  return [paid ? `${paid} paid` : '', waived ? `${waived} waived` : ''].filter(Boolean).join(', ');
}

/** "January to July, Session Fee, Sports Fee". */
export function settledSummary(rows: readonly DueRow[]): string {
  const months = rows.filter((r) => r.month > 0).map((r) => r.month);
  const once = [...new Set(rows.filter((r) => r.month === 0).map((r) => r.fee_head))];
  return [months.length ? monthRange(months, true) : '', ...once].filter(Boolean).join(', ');
}

/** One line per fee for the confirm: "Tuition Fee, Aug to Oct" and what it adds up to. */
export function feeLines(rows: readonly DueRow[]): { label: string; amount: Paisa }[] {
  const byHead = new Map<number, DueRow[]>();
  // Once-a-year fees first, as on the page.
  for (const r of [...rows].sort((a, b) => a.month - b.month))
    byHead.set(r.fee_head_id, [...(byHead.get(r.fee_head_id) ?? []), r]);
  return [...byHead.values()].map((g) => {
    const months = g.filter((r) => r.month > 0).map((r) => r.month);
    return {
      label: months.length ? `${g[0]!.fee_head}, ${monthRange(months)}` : g[0]!.fee_head,
      amount: sumPaisa(g, (r) => r.payable),
    };
  });
}

/** "Cash in hand gets 1,500.00 and Sonali Bank gets 800.00". */
export function destinationText(ds: readonly Destination[]): string {
  const parts = ds.map((d) => `${d.name} gets ${formatMoney(d.amount)}`);
  return parts.length < 2
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export interface Destination {
  /** Cash/bank head id; null = the "Received in" account the cashier picks. */
  id: number | null;
  name: string;
  amount: Paisa;
}

export interface Collection {
  picked: DueRow[];
  total: Paisa;
  /** A picked fee has no fixed deposit account, so "Received in" must be chosen. */
  needsPayHead: boolean;
  destinations: Destination[];
  /** Why Collect is disabled; null = ready. */
  issue: string | null;
}

export function collectionSummary(
  rows: readonly DueRow[],
  picked: ReadonlySet<string>,
  payHead: { id: number; name: string } | null,
): Collection {
  const chosen = rows.filter((r) => r.status === 'due' && picked.has(dueKey(r)));
  const total = sumPaisa(chosen, (r) => r.payable);
  const needsPayHead = chosen.some((r) => !r.deposit);
  const byAccount = new Map<string, Destination>();
  for (const r of chosen) {
    const id = r.deposit?.id ?? payHead?.id ?? null;
    const name = r.deposit?.name ?? payHead?.name ?? 'Not picked yet';
    const k = `${id ?? 'none'}`;
    const d = byAccount.get(k) ?? { id, name, amount: 0 as Paisa };
    byAccount.set(k, { ...d, amount: addPaisa(d.amount, r.payable) });
  }
  const issue =
    chosen.length === 0
      ? 'Tick the fees being paid'
      : needsPayHead && !payHead
        ? 'Pick where the money goes'
        : total <= 0
          ? 'Nothing to collect'
          : null;
  return { picked: chosen, total, needsPayHead, destinations: [...byAccount.values()], issue };
}

/**
 * POST /api/fee-receipts input: only the installments (the server prices them), `pay_head_id`
 * only when a picked fee needs it, and the date the cashier chose.
 */
export function receiptInput(p: {
  studentId: number;
  year: number;
  date: string;
  payHeadId: number | null;
  note: string;
  collection: Collection;
}): FeeReceiptInput {
  return {
    student_id: p.studentId,
    year: p.year,
    date: p.date,
    ...(p.collection.needsPayHead && p.payHeadId ? { pay_head_id: p.payHeadId } : {}),
    ...(p.note.trim() ? { note: p.note.trim() } : {}),
    items: p.collection.picked.map((r) => ({ fee_head_id: r.fee_head_id, month: r.month })),
  };
}

export const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

// ---- Fee structure ------------------------------------------------------------------------

/** Text for a stored amount ("1200", "1200.5" → "1200.50"). */
export const amountText = (p: Paisa) => moneyText(p, false);

/**
 * PUT /api/fee-structures items from the per-head amount fields. Blank = not charged; anything
 * else must be a positive amount with at most two decimals.
 */
export function structureItems(
  heads: readonly Pick<FeeHead, 'id' | 'name'>[],
  texts: Readonly<Record<number, string>>,
): { items: { fee_head_id: number; amount: Paisa }[]; errors: Record<number, string> } {
  const items: { fee_head_id: number; amount: Paisa }[] = [];
  const errors: Record<number, string> = {};
  for (const h of heads) {
    const r = parseMoneyInput(texts[h.id] ?? '');
    if (r.empty) continue;
    if (!r.ok) errors[h.id] = r.error;
    else items.push({ fee_head_id: h.id, amount: r.paisa });
  }
  return { items, errors };
}

/** Did the fields change against what the server has? */
export function structureDirty(
  saved: readonly { fee_head_id: number; amount: Paisa }[],
  items: readonly { fee_head_id: number; amount: Paisa }[],
): boolean {
  if (saved.length !== items.length) return true;
  const m = new Map(saved.map((s) => [s.fee_head_id, s.amount]));
  return items.some((i) => m.get(i.fee_head_id) !== i.amount);
}

// ---- Waivers ------------------------------------------------------------------------------

export function waiverInput(p: {
  studentId: number | null;
  year: number;
  feeHeadId: number | null;
  percent: boolean;
  value: string;
  note: string;
}): { ok: true; input: FeeWaiverInput } | { ok: false; error: string } {
  if (!p.studentId) return { ok: false, error: 'Pick a student' };
  const v = p.percent ? parsePercentInput(p.value) : parseMoneyInput(p.value);
  if (v.empty) return { ok: false, error: 'Enter a waiver amount' };
  if (!v.ok) return { ok: false, error: v.error };
  return {
    ok: true,
    input: {
      student_id: p.studentId,
      year: p.year,
      ...(p.feeHeadId ? { fee_head_id: p.feeHeadId } : {}),
      percent: p.percent,
      value: v.paisa,
      ...(p.note.trim() ? { note: p.note.trim() } : {}),
    },
  };
}

/** "12.5%" or "1,200.00" (percent values are stored in hundredths, like paisa). */
export const waiverValueLabel = (w: Pick<FeeWaiver, 'percent' | 'value'>) =>
  w.percent ? `${amountText(w.value)}%` : formatMoney(w.value);

// ---- Student finder ------------------------------------------------------------------------

/**
 * What to ask the server for the typed text: a short number is a roll once a class is picked, a
 * class on its own lists it, and other text needs two letters. null = nothing to look for yet.
 */
export function finderQuery(
  text: string,
  cls: number | null,
): { roll?: number; search?: string } | null {
  const t = text.trim();
  if (/^\d{1,4}$/.test(t)) return cls === null ? null : { roll: Number(t) };
  if (t.length >= 2) return { search: t };
  return cls === null ? null : {};
}

// ---- Student picker (class → section → search) --------------------------------------------

export interface PickerStudent {
  id: number;
  name: string;
  roll: number;
  section: string;
  class: number;
}

export const sectionsOf = (list: readonly PickerStudent[]) =>
  [...new Set(list.map((s) => s.section))].filter(Boolean).sort();

export function filterPicker(
  list: readonly PickerStudent[],
  section: string,
  search: string,
): PickerStudent[] {
  const q = search.trim().toLowerCase();
  return list
    .filter(
      (s) =>
        (!section || s.section === section) &&
        (!q || s.name.toLowerCase().includes(q) || String(s.roll) === q),
    )
    .sort((a, b) => a.section.localeCompare(b.section) || a.roll - b.roll);
}

// ---- Receipts -----------------------------------------------------------------------------

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Today, 15 October", "Wed 14 October", with the year when it isn't this one. */
export function dayHeading(ymd: string, today: string): string {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  const day = `${d} ${monthName(m)}${ymd.slice(0, 4) === today.slice(0, 4) ? '' : ` ${y}`}`;
  if (ymd === today) return `Today, ${day}`;
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]} ${day}`;
}

export interface ReceiptDay {
  date: string;
  rows: FeeReceiptListItem[];
  total: Paisa;
}

/** Receipts under their day, newest day first (the server already sends them in that order). */
export function receiptDays(rows: readonly FeeReceiptListItem[]): ReceiptDay[] {
  const days = new Map<string, FeeReceiptListItem[]>();
  for (const r of rows) days.set(r.date, [...(days.get(r.date) ?? []), r]);
  return [...days].map(([date, list]) => ({
    date,
    rows: list,
    total: sumPaisa(list, (r) => r.total),
  }));
}

export const accountNames = (r: Pick<FeeReceiptListItem, 'accounts'>) =>
  r.accounts.map((a) => a.name).join(', ') || '–';

/** "Cash in hand 1,500.00 and Sonali Bank 800.00", or just the name when there is one. */
export function receivedIn(accounts: FeeReceiptListItem['accounts']): string {
  if (accounts.length < 2) return accounts[0]?.name ?? '–';
  const parts = accounts.map((a) => `${a.name} ${formatMoney(a.amount)}`);
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** "Tuition Fee, Aug" for one receipt item. */
export const itemLabel = (i: Pick<FeeReceiptItem, 'fee_head' | 'month'>) =>
  i.month > 0 ? `${i.fee_head}, ${monthLabel(i.month)}` : i.fee_head;

// ---- Reports ------------------------------------------------------------------------------

/** Bar heights for "Last 7 days" (0-100), from paisa so the ratio is exact. */
export function barHeights(days: readonly { total: Paisa }[]): number[] {
  const peak = Math.max(1, ...days.map((d) => d.total));
  return days.map((d) => Math.max(2, (d.total / peak) * 100));
}

export const monthStartYmd = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
