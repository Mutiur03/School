// Throwaway: account heads, vouchers, years and reports with the mockup's one set of books.
import type { Page, Route } from '@playwright/test';
import type { Mode } from './accounts-mock';

type Head = [id: number, name: string, type: string, now: number, opening?: number, cash?: string];
const H: Head[] = [
  [1, 'Cash in hand', 'asset', 26480, 18000, ''],
  [2, 'Sonali Bank', 'asset', 540380, 337000, 'Sonali Bank PLC'],
  [3, 'Furniture', 'asset', 285000, 250000],
  [4, 'Library books', 'asset', 45000, 45000],
  [5, 'Salaries payable', 'liability', 25000, 40000],
  [6, 'Opening Balance Equity', 'equity', 610000, 610000],
  [7, 'Retained Earnings', 'equity', 38000],
  [8, 'Donations', 'income', 60000],
  [13, 'Exam Fees', 'income', 152800],
  [12, 'ICT Fees', 'income', 91350],
  [14, 'Session Fees', 'income', 285000],
  [15, 'Sports Fees', 'income', 30000],
  [11, 'Tuition Fees', 'income', 984600],
  [21, 'Electricity', 'expense', 48350],
  [22, 'Repairs', 'expense', 37500],
  [23, 'Sports day', 'expense', 22400],
  [24, 'Staff salaries', 'expense', 216000],
  [25, 'Stationery', 'expense', 29640],
  [26, 'Teacher salaries', 'expense', 1026000],
];
const heads = H.map(([id, name, type, , opening, cash]) => ({
  id,
  name,
  type,
  code: null,
  parent_id: null,
  is_cash_bank: cash !== undefined,
  bank_name: cash || null,
  account_no: null,
  is_active: true,
  opening_balance: opening ?? 0,
  opening_date: '2025-01-01',
}));
const of = (type: string) => H.filter((h) => h[2] === type);
const amounts = (type: string) =>
  of(type).map(([head_id, name, , amount]) => ({ head_id, name, parent_id: null, amount }));
const sum = (type: string) => of(type).reduce((a, h) => a + h[3], 0);
const TI = sum('income');
const TE = sum('expense');

const CENTERS = [
  { id: 1, name: 'Library', code: 'LIB', is_active: true },
  { id: 2, name: 'Science lab', code: 'SCI', is_active: true },
  { id: 3, name: 'Sports', code: 'SPT', is_active: true },
  { id: 4, name: 'Building fund 2025', code: 'BLD', is_active: false },
];
const byName = (name: string) => H.find((h) => h[1] === name)!;
let lineId = 1;
const ln = (name: string, debit: number, credit: number) => {
  const h = byName(name);
  return {
    id: lineId++,
    head_id: h[0],
    head: { id: h[0], name, type: h[2] },
    cost_center_id: null,
    cost_center: null,
    debit,
    credit,
    note: null,
  };
};
const V = (
  no: number,
  type: 'receipt' | 'payment' | 'contra' | 'journal',
  date: string,
  narration: string,
  reference: string,
  total: number,
  lines: ReturnType<typeof ln>[],
  receipt: number | null = null,
) => ({
  id: no,
  voucher_no: `${{ receipt: 'RV', payment: 'PV', contra: 'CV', journal: 'JV' }[type]}-${no}`,
  type,
  date: `2026-10-${date}`,
  narration,
  reference: reference || null,
  total,
  fee_receipt_no: receipt,
  is_opening: false,
  is_closing: false,
  lines,
});
const fee = (no: number, date: string, r: number, who: string, total: number) =>
  V(
    no,
    'receipt',
    date,
    `Fee receipt #${r}, ${who}`,
    `FR-${r}`,
    total,
    [ln('Cash in hand', total, 0), ln('Tuition Fees', 0, total)],
    r,
  );
const VOUCHERS = [
  V(
    2291,
    'receipt',
    '15',
    'Fee receipt #1284, Nusrat Jahan',
    'FR-1284',
    2300,
    [
      ln('Cash in hand', 1500, 0),
      ln('Sonali Bank', 800, 0),
      ln('Exam Fees', 0, 800),
      ln('ICT Fees', 0, 150),
      ln('Tuition Fees', 0, 1350),
    ],
    1284,
  ),
  fee(2290, '15', 1283, 'Tanvir Ahmed', 1450),
  fee(2289, '15', 1282, 'Sumaiya Akter', 650),
  fee(2288, '15', 1281, 'Rakib Hossain', 3900),
  V(2287, 'payment', '15', 'September electricity bill', 'Bill 88120', 5350, [
    ln('Electricity', 5350, 0),
    ln('Cash in hand', 0, 5350),
  ]),
  V(2286, 'contra', '14', 'Cash put in the bank', 'Slip 4471', 20000, [
    ln('Sonali Bank', 20000, 0),
    ln('Cash in hand', 0, 20000),
  ]),
  fee(2285, '14', 1280, 'Farhana Islam', 1300),
  fee(2284, '14', 1279, 'Mehedi Hasan', 650),
  fee(2282, '14', 1278, 'Jannatul Ferdous', 2100),
  V(2279, 'payment', '12', 'Chalk, markers, paper', '', 2840, [
    ln('Stationery', 2840, 0),
    ln('Cash in hand', 0, 2840),
  ]),
  V(2270, 'journal', '10', 'Staff salary due for September', '', 25000, [
    ln('Staff salaries', 25000, 0),
    ln('Salaries payable', 0, 25000),
  ]),
  V(2266, 'receipt', '08', 'Donation for sports day', '', 10000, [
    ln('Cash in hand', 10000, 0),
    ln('Donations', 0, 10000),
  ]),
];
const YEARS = [
  {
    year: 2026,
    closed: false,
    closed_at: null,
    income: TI,
    expense: TE,
    net: TI - TE,
    can_close: true,
    can_reopen: false,
  },
  {
    year: 2025,
    closed: true,
    closed_at: '2026-01-12T05:00:00.000Z',
    income: 1412300,
    expense: 1374300,
    net: 38000,
    can_close: false,
    can_reopen: true,
  },
];
const LEDGER: [string, number, number, number][] = [
  ['Donation for sports day', 2266, 10000, 0],
  ['Chalk, markers, paper', 2279, 0, 2840],
  ['Fee receipt #1279, Mehedi Hasan', 2284, 650, 0],
  ['Fee receipt #1280, Farhana Islam', 2285, 1300, 0],
  ['Cash put in the bank', 2286, 0, 20000],
  ['September electricity bill', 2287, 0, 5350],
  ['Fee receipt #1282, Sumaiya Akter', 2289, 650, 0],
  ['Fee receipt #1283, Tanvir Ahmed', 2290, 1450, 0],
  ['Fee receipt #1284, Nusrat Jahan', 2291, 1500, 0],
];

export async function books(page: Page, mode: Mode, off = 0) {
  const ok = (r: Route, data: unknown) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data }),
    });
  const none = mode === 'empty' || mode === 'none' || mode === 'setup';
  const get = (re: RegExp, data: () => unknown, empty: unknown = []) =>
    page.route(re, (r) => {
      if (r.request().method() !== 'GET') return ok(r, { id: 99 });
      if (mode === 'loading') return new Promise<void>(() => {});
      return ok(r, none ? empty : data());
    });
  await get(/\/api\/acc-heads(\/|\?|$)/, () => heads);
  await get(/\/api\/cost-centers(\/|\?|$)/, () => CENTERS);
  await get(/\/api\/vouchers(\/|\?|$)/, () => VOUCHERS);
  await get(/\/api\/acc-years(\/|\?|$)/, () => YEARS);
  let bal = 26480 - LEDGER.reduce((a, l) => a + l[2] - l[3], 0);
  const opening = bal;
  const rows = LEDGER.map(([narration, no, debit, credit]) => {
    bal += debit - credit;
    const v = VOUCHERS.find((x) => x.id === no)!;
    return {
      voucher_id: no,
      voucher_no: v.voucher_no,
      date: v.date,
      type: v.type,
      narration,
      note: null,
      debit,
      credit,
      balance: bal,
    };
  });
  await get(/\/api\/acc-reports\/ledger/, () => ({
    head: { id: 1, name: 'Cash in hand', type: 'asset' },
    opening,
    rows,
    closing: bal,
  }));
  const dr = (t: string) => t === 'asset' || t === 'expense';
  const tb = [
    ...of('asset'),
    ...of('liability'),
    ...of('equity'),
    ...of('income'),
    ...of('expense'),
  ].map(([head_id, name, type, v]) => ({
    head_id,
    code: null,
    name,
    type,
    parent_id: null,
    debit: dr(type) ? v : 0,
    credit: dr(type) ? 0 : v - (name === 'Exam Fees' ? off : 0),
  }));
  await get(
    /\/api\/acc-reports\/trial-balance/,
    () => ({
      rows: tb,
      total_debit: tb.reduce((a, r) => a + r.debit, 0),
      total_credit: tb.reduce((a, r) => a + r.credit, 0),
    }),
    { rows: [], total_debit: 0, total_credit: 0 },
  );
  await get(
    /\/api\/acc-reports\/income-expense/,
    () => ({
      income: amounts('income'),
      expense: amounts('expense'),
      total_income: TI,
      total_expense: TE,
      net: TI - TE,
    }),
    { income: [], expense: [], total_income: 0, total_expense: 0, net: 0 },
  );
  await get(
    /\/api\/acc-reports\/balance-sheet/,
    () => ({
      assets: amounts('asset'),
      liabilities: amounts('liability'),
      equity: amounts('equity'),
      surplus: TI - TE,
      total_assets: sum('asset'),
      total_liabilities_equity: sum('liability') + sum('equity') + TI - TE,
    }),
    {
      assets: [],
      liabilities: [],
      equity: [],
      surplus: 0,
      total_assets: 0,
      total_liabilities_equity: 0,
    },
  );
  await get(
    /\/api\/acc-reports\/cost-center/,
    () => ({
      rows: [
        ['Library', 0, 12300],
        ['Science lab', 0, 18900],
        ['Sports', 60000, 22400],
      ].map(([n, i, e], k) => ({
        cost_center_id: k + 1,
        cost_center_name: n,
        income: i,
        expense: e,
        net: Number(i) - Number(e),
      })),
    }),
    { rows: [] },
  );
}
