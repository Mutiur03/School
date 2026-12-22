/**
 * Pure logic behind the accounts pages (dashboard/src/pages/Admin/Accounts/heads.ts, the report
 * pages and FiscalYears). Amounts are integer paisa; every subtotal is an integer sum.
 */
import type { AccHeadType, VoucherType } from '@school/shared-schemas';
import type {
  AccHead,
  AccHeadInput,
  AccYear,
  AmountRow,
  BalanceSheetReport,
  CostCenterReportRow,
  TrialBalanceRow,
  Voucher,
} from '@/lib/api/accounts';
import { formatDay } from '@/features/holidays/model';
import {
  absPaisa,
  addPaisa,
  formatMoney,
  negPaisa,
  parseMoneyInput,
  subPaisa,
  sumPaisa,
  ZERO,
  type Paisa,
} from '@/lib/money/money';

export const ACC_TYPES: readonly AccHeadType[] = [
  'asset',
  'liability',
  'equity',
  'income',
  'expense',
];

/** System equity head that balances the opening voucher (shared-schemas OPENING_EQUITY_NAME). */
export const OPENING_EQUITY = 'Opening Balance Equity';

export const TYPE_LABELS: Record<AccHeadType, string> = {
  asset: 'Assets',
  liability: 'Liabilities',
  equity: 'Equity',
  income: 'Income',
  expense: 'Expenses',
};

/** The five types in plain words: what each one is, and what usually goes in it. */
export const TYPE_MEANING: Record<AccHeadType, { what: string; example: string }> = {
  asset: { what: 'What the school owns', example: 'Cash, bank, furniture' },
  liability: { what: 'What the school owes', example: 'Salaries not paid yet, loans' },
  equity: { what: "The school's own funds", example: 'Worked out for you' },
  income: { what: 'Money earned', example: 'Fees, donations' },
  expense: { what: 'Money spent', example: 'Salaries, bills, repairs' },
};
/** "Assets: what the school owns" for the Type field. */
export const typeOptions = ACC_TYPES.map((value) => {
  const { what } = TYPE_MEANING[value];
  return { value, label: `${TYPE_LABELS[value]}: ${what[0]!.toLowerCase()}${what.slice(1)}` };
});

/** System equity head a closed year's result moves into (the server's acc-year service). */
export const RETAINED_EARNINGS = 'Retained Earnings';

export const VOUCHER_MODES: { type: VoucherType; label: string }[] = [
  { type: 'receipt', label: 'Income' },
  { type: 'payment', label: 'Expense' },
  { type: 'contra', label: 'Transfer' },
  { type: 'journal', label: 'Journal' },
];
export const VOUCHER_LABEL = Object.fromEntries(
  VOUCHER_MODES.map((m) => [m.type, m.label]),
) as Record<VoucherType, string>;

export const VOUCHER_ABOUT: Record<VoucherType, string> = {
  receipt: 'money the school received',
  payment: 'money the school paid out',
  contra: 'money moved between your own accounts',
  journal: "for corrections and anything the other three don't cover",
};
export const VOUCHER_TONE: Record<VoucherType, 'green' | 'amber' | 'blue' | 'violet'> = {
  receipt: 'green',
  payment: 'amber',
  contra: 'blue',
  journal: 'violet',
};

/** Types that can carry an opening balance (income/expense start every year at zero). */
export const OPENING_TYPES: readonly AccHeadType[] = ['asset', 'liability', 'equity'];
export const defaultOpeningDate = (now = new Date()) => `${now.getFullYear()}-01-01`;

type TreeHead = Pick<AccHead, 'id' | 'parent_id' | 'code' | 'name'>;

/** Heads of one type, parents first with children (depth-indented) right after. */
export function flattenTree<T extends TreeHead>(heads: readonly T[]): { head: T; depth: number }[] {
  const ids = new Set(heads.map((h) => h.id));
  const byParent = new Map<number | null, T[]>();
  for (const h of heads) {
    const key = h.parent_id != null && ids.has(h.parent_id) ? h.parent_id : null;
    byParent.set(key, [...(byParent.get(key) ?? []), h]);
  }
  const out: { head: T; depth: number }[] = [];
  const seen = new Set<number>();
  const walk = (parent: number | null, depth: number) => {
    for (const head of [...(byParent.get(parent) ?? [])].sort((a, b) =>
      (a.code ?? a.name).localeCompare(b.code ?? b.name),
    )) {
      if (seen.has(head.id)) continue;
      seen.add(head.id);
      out.push({ head, depth });
      walk(head.id, depth + 1);
    }
  };
  walk(null, 0);
  // A parent cycle (the server only blocks self-parenting) would hide heads: list them at the top.
  for (const h of heads) if (!seen.has(h.id)) out.push({ head: h, depth: 0 });
  return out;
}

export const groupByType = <T extends TreeHead & { type: AccHeadType }>(heads: readonly T[]) =>
  ACC_TYPES.map((type) => ({ type, rows: flattenTree(heads.filter((h) => h.type === type)) }));

/** Walk parent_id up to the root head (guards against cycles). */
export function topAncestor(id: number, byId: ReadonlyMap<number, Pick<AccHead, 'parent_id'>>) {
  let cur = id;
  const seen = new Set<number>();
  while (!seen.has(cur)) {
    seen.add(cur);
    const parent = byId.get(cur)?.parent_id;
    if (parent == null || !byId.has(parent)) break;
    cur = parent;
  }
  return cur;
}

export function depthOf(id: number, byId: ReadonlyMap<number, Pick<AccHead, 'parent_id'>>) {
  let d = 0;
  for (let cur = byId.get(id)?.parent_id; cur != null && d < 10; cur = byId.get(cur)?.parent_id)
    d++;
  return d;
}

/** Select options grouped by type, children indented (web GroupedHeadOptions). */
export function headOptions(heads: readonly AccHead[]) {
  return groupByType(heads).flatMap((g) =>
    g.rows.map(({ head, depth }) => ({
      value: head.id,
      label: `${'  '.repeat(depth)}${head.name} · ${TYPE_LABELS[g.type]}`,
    })),
  );
}

// ---- Account head form --------------------------------------------------------------------

export const canHaveOpening = (type: AccHeadType, editing: Pick<AccHead, 'name'> | null) =>
  OPENING_TYPES.includes(type) && editing?.name !== OPENING_EQUITY;

/**
 * Heads the books keep up by themselves: no edit or delete. Retained Earnings stays editable only
 * where someone gave it a starting balance.
 */
export const isSystemHead = (h: Pick<AccHead, 'name' | 'type' | 'opening_balance'>) =>
  h.type === 'equity' &&
  (h.name === OPENING_EQUITY || (h.name === RETAINED_EARNINGS && !h.opening_balance));

/** What Opening Balance Equity has to be: starting assets less starting liabilities and equity. */
export const openingEquity = (
  heads: readonly Pick<AccHead, 'name' | 'type' | 'opening_balance'>[],
): Paisa =>
  sumPaisa(
    heads.filter((h) => h.name !== OPENING_EQUITY),
    (h) => (h.type === 'asset' ? h.opening_balance : negPaisa(h.opening_balance)),
  );

/** The head and Opening Balance Equity, now and after its starting balance changes. */
export function openingChange(
  heads: readonly AccHead[],
  editing: AccHead,
  next: Paisa,
): { name: string; now: Paisa; after: Paisa }[] {
  const after = heads.map((h) => (h.id === editing.id ? { ...h, opening_balance: next } : h));
  return [
    { name: editing.name, now: editing.opening_balance, after: next },
    { name: OPENING_EQUITY, now: openingEquity(heads), after: openingEquity(after) },
  ];
}

export interface StarterHead {
  name: string;
  type: AccHeadType;
  cashBank?: boolean;
  /** Not ticked at first. */
  off?: boolean;
}
/** "Usual school list" for a school with no account heads yet. */
export const STARTER_HEADS: readonly { group: string; items: readonly StarterHead[] }[] = [
  {
    group: 'Cash and bank',
    items: [
      { name: 'Cash in hand', type: 'asset', cashBank: true },
      { name: 'Bank account', type: 'asset', cashBank: true },
    ],
  },
  {
    group: 'Money spent',
    items: [
      { name: 'Teacher salaries', type: 'expense' },
      { name: 'Staff salaries', type: 'expense' },
      { name: 'Electricity', type: 'expense' },
      { name: 'Stationery', type: 'expense' },
      { name: 'Repairs', type: 'expense' },
      { name: 'Exam costs', type: 'expense', off: true },
    ],
  },
  {
    group: 'Other',
    items: [
      { name: 'Furniture', type: 'asset' },
      { name: 'Donations', type: 'income' },
    ],
  },
];

export const starterInput = (h: StarterHead): AccHeadInput => ({
  name: h.name,
  code: null,
  type: h.type,
  parent_id: null,
  is_cash_bank: !!h.cashBank,
  bank_name: null,
  account_no: null,
  is_active: true,
  opening_date: null,
});

export interface AccHeadForm {
  name: string;
  code: string;
  type: AccHeadType;
  parent_id: number | null;
  is_cash_bank: boolean;
  bank_name: string;
  account_no: string;
  is_active: boolean;
  opening_balance: string;
  opening_date: string;
}

/**
 * Form → request, as the web does it: cash/bank only for assets (bank details dropped
 * otherwise), a parent only if it is still a valid option, the opening balance parsed exactly
 * (negative = the other side) and sent only for asset/liability/equity heads; blank on edit = 0.
 */
export function accHeadInput(
  f: AccHeadForm,
  editing: AccHead | null,
  heads: readonly AccHead[],
): { ok: true; input: AccHeadInput } | { ok: false; field: keyof AccHeadForm; error: string } {
  const name = f.name.trim();
  if (!name) return { ok: false, field: 'name', error: 'Name is required' };
  if (name.length > 100) return { ok: false, field: 'name', error: 'Name is too long' };
  const cash = f.type === 'asset' && f.is_cash_bank;
  const parentOk = heads.some(
    (h) => h.id === f.parent_id && h.type === f.type && h.id !== editing?.id,
  );
  const opening = canHaveOpening(f.type, editing);
  let opening_balance: Paisa | undefined;
  if (opening) {
    const r = parseMoneyInput(f.opening_balance, { allowNegative: true, allowZero: true });
    if (!r.ok) return { ok: false, field: 'opening_balance', error: r.error };
    opening_balance = r.empty ? (editing ? ZERO : undefined) : r.paisa;
    if (opening_balance !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(f.opening_date))
      return { ok: false, field: 'opening_date', error: 'Pick the opening date' };
  }
  const text = (s: string) => (s.trim() ? s.trim() : null);
  return {
    ok: true,
    input: {
      name,
      code: text(f.code),
      type: f.type,
      parent_id: parentOk ? f.parent_id : null,
      is_cash_bank: cash,
      bank_name: cash ? text(f.bank_name) : null,
      account_no: cash ? text(f.account_no) : null,
      is_active: f.is_active,
      ...(opening_balance !== undefined ? { opening_balance } : {}),
      opening_date: opening ? text(f.opening_date) : null,
    },
  };
}

/** The opening balance moves the opening voucher, so a change gets its own confirm. */
export const openingChanged = (editing: AccHead | null, input: AccHeadInput) =>
  input.opening_balance !== undefined && input.opening_balance !== (editing?.opening_balance ?? 0);

// ---- Vouchers -----------------------------------------------------------------------------

/** Locked vouchers can't be edited here (the server refuses them too). */
export function voucherLock(v: Voucher, closedYears: ReadonlySet<number>): string | null {
  if (v.is_closing) return 'Year-end closing';
  if (v.is_opening) return 'Opening balances';
  if (v.fee_receipt_no) return `Fee receipt #${v.fee_receipt_no}`;
  if (closedYears.has(Number(v.date.slice(0, 4)))) return 'Year closed';
  return null;
}

/** Why a voucher is locked, how to change it, and the page that does it. */
export function lockHelp(
  v: Pick<Voucher, 'date' | 'fee_receipt_no'>,
  lock: string,
): { text: string; label: string; href: string } {
  if (lock === 'Year-end closing')
    return {
      text: 'It was made when the year was closed. To undo it, reopen the year.',
      label: 'Fiscal years',
      href: '/accounts/years',
    };
  if (lock === 'Opening balances')
    return {
      text: 'It holds the starting balances. Change them on each account head.',
      label: 'Account heads',
      href: '/accounts/heads',
    };
  if (lock === 'Year closed')
    return {
      text: `${v.date.slice(0, 4)} is closed. Reopen the year to change this voucher.`,
      label: 'Fiscal years',
      href: '/accounts/years',
    };
  return {
    text: `It came from fee receipt #${v.fee_receipt_no}. To undo it, delete that receipt.`,
    label: 'Open receipt',
    href: `/fees/receipts?no=${v.fee_receipt_no}&date=${v.date}`,
  };
}

/** What deleting a voucher does to the books, in one sentence or two. */
export function deleteVoucherMessage(v: Voucher): string {
  const name = (l?: Voucher['lines'][number]) => l?.head?.name ?? 'the account';
  const dr = v.lines.find((l) => l.debit > 0);
  const cr = v.lines.find((l) => l.credit > 0);
  const what = `${v.narration ? `${v.narration}, ` : ''}\u09F3${formatMoney(v.total)}.`;
  const effect =
    v.type === 'payment'
      ? `The money goes back to ${name(cr)} in every report.`
      : v.type === 'receipt'
        ? `The money comes out of ${name(dr)} in every report.`
        : v.type === 'contra'
          ? `The money goes back from ${name(dr)} to ${name(cr)} in every report.`
          : 'All its lines come out of every report.';
  return `${what} ${effect} This can't be undone.`;
}

// ---- Reports ------------------------------------------------------------------------------

export type TbRow = TrialBalanceRow & { depth: number };

/**
 * Trial balance rows. Short: every head rolled into its top-level parent and netted to one side,
 * with totals summed here; Full: the server's rows and totals.
 */
export function trialBalanceView(
  rows: readonly TrialBalanceRow[],
  heads: readonly AccHead[],
  short: boolean,
  serverTotals: { debit: Paisa; credit: Paisa },
): { rows: TbRow[]; debit: Paisa; credit: Paisa; difference: Paisa; hasCodes: boolean } {
  const byId = new Map(heads.map((h) => [h.id, h]));
  let out: TbRow[] = rows.map((r) => ({ ...r, depth: depthOf(r.head_id, byId) }));
  if (short) {
    const rolled = new Map<number, TbRow>();
    for (const r of out) {
      const topId = topAncestor(r.head_id, byId);
      const top = byId.get(topId);
      const acc = rolled.get(topId) ?? {
        ...r,
        head_id: topId,
        code: top?.code ?? r.code,
        name: top?.name ?? r.name,
        parent_id: null,
        debit: ZERO,
        credit: ZERO,
        depth: 0,
      };
      rolled.set(topId, {
        ...acc,
        debit: addPaisa(acc.debit, r.debit),
        credit: addPaisa(acc.credit, r.credit),
      });
    }
    out = [...rolled.values()].map((r) => {
      const net = subPaisa(r.debit, r.credit);
      return { ...r, debit: net > 0 ? net : ZERO, credit: net < 0 ? negPaisa(net) : ZERO };
    });
  }
  const debit = short ? sumPaisa(out, (r) => r.debit) : serverTotals.debit;
  const credit = short ? sumPaisa(out, (r) => r.credit) : serverTotals.credit;
  return {
    rows: out,
    debit,
    credit,
    difference: absPaisa(subPaisa(debit, credit)),
    hasCodes: out.some((r) => r.code),
  };
}

/** The line over the trial balance: matching totals, or how far off and what to do. */
export function trialBalanceNote(
  v: { debit: Paisa; credit: Paisa; difference: Paisa },
  short = false,
): { tone: 'ok' | 'error'; title?: string; text: string } {
  if (v.difference === 0)
    return {
      tone: 'ok',
      text: `Balanced: debit and credit are both \u09F3${formatMoney(v.debit)}.`,
    };
  const [more, less] = v.debit > v.credit ? ['Debit', 'credit'] : ['Credit', 'debit'];
  return {
    tone: 'error',
    title: `Out of balance by \u09F3${formatMoney(v.difference)}`,
    text: short
      ? `Debit ${formatMoney(v.debit)}, credit ${formatMoney(v.credit)}.`
      : `${more} is \u09F3${formatMoney(v.difference)} more than ${less}. Look for the voucher that caused it, and write it again.`,
  };
}

/** A ledger balance (debit positive) on the account's own side: owed and earned read as plus. */
export const naturalBalance = (balance: Paisa, type: AccHeadType): Paisa =>
  type === 'asset' || type === 'expense' ? balance : negPaisa(balance);

export interface AmountGroup {
  parent: { id: number; name: string } | null;
  subtotal: Paisa;
  rows: AmountRow[];
}

/** AmountTable: rows under their parent head (when it exists), each group with a subtotal. */
export function amountGroups(
  rows: readonly AmountRow[],
  byId: ReadonlyMap<number, Pick<AccHead, 'name'>>,
): AmountGroup[] {
  const groups = new Map<number | null, AmountRow[]>();
  for (const r of rows) {
    const key = r.parent_id != null && byId.has(r.parent_id) ? r.parent_id : null;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups].map(([id, items]) => ({
    parent: id == null ? null : { id, name: byId.get(id)?.name ?? '' },
    subtotal: sumPaisa(items, (r) => r.amount),
    rows: items,
  }));
}

/** Balance sheet: liabilities total, equity total (incl. surplus) and the balanced check. */
export function balanceSheetView(d: BalanceSheetReport) {
  const liabilities = sumPaisa(d.liabilities, (r) => r.amount);
  const equity = subPaisa(d.total_liabilities_equity, liabilities);
  const difference = absPaisa(subPaisa(d.total_assets, d.total_liabilities_equity));
  return { liabilities, equity, difference, balanced: difference === 0 };
}

export function costCenterTotals(rows: readonly CostCenterReportRow[]) {
  return {
    income: sumPaisa(rows, (r) => r.income),
    expense: sumPaisa(rows, (r) => r.expense),
    net: sumPaisa(rows, (r) => r.net),
  };
}

// ---- Fiscal years -------------------------------------------------------------------------

/** The year still runs today, so closing it now is early. */
export const yearRunning = (year: number, today: string) => today <= `${year}-12-31`;

export const reopenYearMessage = (y: Pick<AccYear, 'year' | 'net'>) =>
  `Entries in ${y.year} can be changed again, and its ${y.net < 0 ? 'loss of ' : ''}` +
  `\u09F3${formatMoney(absPaisa(y.net))} comes back out of Retained Earnings. ` +
  `Close it again when you finish.`;

/**
 * Why a year's button is off: years close oldest first and reopen newest first, and a year that has
 * not started yet cannot be closed (a voucher dated ahead lists it; the server refuses it).
 */
export function yearHold(y: AccYear, years: readonly AccYear[], today: string): string | null {
  if (y.closed) {
    if (y.can_reopen) return null;
    const later = Math.max(...years.filter((x) => x.closed).map((x) => x.year));
    return `Reopen ${later} first`;
  }
  if (`${y.year}-01-01` > today) return `${y.year} has not started yet`;
  if (y.can_close) return null;
  const earlier = Math.min(...years.filter((x) => !x.closed).map((x) => x.year));
  return `Close ${earlier} first`;
}

/** Calendar-year shortcut for reports: the year whose 1 Jan - 31 Dec matches, else null. */
export function pickedYear(from: string | undefined, to: string, years: readonly number[]) {
  return (
    years.find((y) => to === `${y}-12-31` && (from === undefined || from === `${y}-01-01`)) ?? null
  );
}

/** "1 Jan to 15 Oct 2026"; both years when they differ. */
export function spanText(from: string, to: string): string {
  const [a, b] = [formatDay(from), formatDay(to)];
  return `${from.slice(0, 4) === to.slice(0, 4) ? a.replace(/ \d{4}$/, '') : a} to ${b}`;
}

export const reportYears = (now = new Date()) =>
  Array.from({ length: 8 }, (_, i) => now.getFullYear() - i);

// ---- Quick add head (web QuickHeadPopup, inside the voucher form) --------------------------

export interface QuickHeadPreset {
  /** Locks the type when the field only takes one (income / expense rows, cash/bank picker). */
  type?: AccHeadType;
  cashBank?: boolean;
}

export interface QuickHeadForm {
  name: string;
  type: AccHeadType;
  cashBank: boolean;
  bankName: string;
  accountNo: string;
  opening: string;
  openingDate: string;
}

export const quickHeadDefaults = (
  preset: QuickHeadPreset,
  heads: readonly Pick<AccHead, 'opening_date'>[],
  now = new Date(),
): QuickHeadForm => ({
  name: '',
  type: preset.type ?? 'expense',
  cashBank: preset.cashBank ?? false,
  bankName: '',
  accountNo: '',
  opening: '',
  openingDate: heads.find((h) => h.opening_date)?.opening_date ?? defaultOpeningDate(now),
});

/** Names are unique per school; case-insensitive so look-alikes are caught before the server. */
export const quickHeadClash = (heads: readonly AccHead[], name: string) => {
  const n = name.trim().toLowerCase();
  return n ? heads.find((h) => h.name.toLowerCase() === n) : undefined;
};

export const clashMessage = (name: string) =>
  `"${name}" already exists. Pick it from the list, or use another name.`;

/** The minimal head the web's quick popup creates: top level, no code, active. */
export function quickHeadInput(f: QuickHeadForm, heads: readonly AccHead[]) {
  const clash = quickHeadClash(heads, f.name);
  if (clash) {
    return {
      ok: false as const,
      field: 'name' as const,
      error: clashMessage(clash.name),
    };
  }
  return accHeadInput(
    {
      name: f.name,
      code: '',
      type: f.type,
      parent_id: null,
      is_cash_bank: f.type === 'asset' && f.cashBank,
      bank_name: f.bankName,
      account_no: f.accountNo,
      is_active: true,
      opening_balance: f.opening,
      opening_date: f.openingDate,
    },
    null,
    heads,
  );
}
