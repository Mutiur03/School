// Throwaway: school admin API mocked with the "Accounts and fees" mockup's sample data.
import type { Page, Route } from '@playwright/test';
import { books } from './books-mock';

export const ok = (r: Route, data: unknown) =>
  r.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data }),
  });
const fail = (r: Route, message: string, status = 400) =>
  r.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ success: false, message }),
  });

export const CLASSES = [
  { class: 4, sections: [] },
  { class: 5, sections: [] },
  { class: 6, sections: ['A', 'B'] },
  { class: 7, sections: ['A', 'B'] },
  { class: 8, sections: ['A'] },
  { class: 9, sections: ['Science', 'Humanities'] },
  { class: 10, sections: ['Science', 'Humanities'] },
];
const stu = (
  id: number,
  name: string,
  cls: number,
  section: string,
  roll: number,
  father: string,
) => ({
  id,
  enrollment_id: id,
  login_id: 20260000 + id,
  name,
  father_name: father,
  father_phone: '01711000000',
  roll,
  class: cls,
  section,
  available: true,
  status: 'Pending',
});
export const STUDENTS = [
  stu(1, 'Nusrat Jahan', 7, 'A', 12, 'Kamrul Hasan'),
  stu(2, 'Nusrat Jahan Mim', 9, 'Science', 18, 'Abdul Mannan'),
  stu(3, 'Nusrat Tabassum', 6, 'B', 7, 'Golam Mostafa'),
  stu(4, 'Ishrat Nusrat', 10, 'Humanities', 2, 'Shah Alam'),
  stu(5, 'Arif Hossain', 5, '', 3, 'Nurul Islam'),
];
const BANK = { id: 2, name: 'Sonali Bank' };
const CASH = { id: 1, name: 'Cash in hand' };

export const HEADS = [
  {
    id: 1,
    name: 'Tuition Fee',
    frequency: 'monthly',
    income: 'Tuition Fees',
    dep: null,
    w: true,
    on: true,
  },
  {
    id: 2,
    name: 'ICT Fee',
    frequency: 'monthly',
    income: 'ICT Fees',
    dep: null,
    w: true,
    on: true,
  },
  { id: 3, name: 'Exam Fee', frequency: 'once', income: 'Exam Fees', dep: BANK, w: true, on: true },
  {
    id: 4,
    name: 'Session Fee',
    frequency: 'once',
    income: 'Session Fees',
    dep: BANK,
    w: false,
    on: true,
  },
  {
    id: 5,
    name: 'Sports Fee',
    frequency: 'once',
    income: 'Sports Fees',
    dep: null,
    w: true,
    on: true,
  },
  {
    id: 6,
    name: 'Lab Fee',
    frequency: 'monthly',
    income: 'Lab Fees',
    dep: null,
    w: true,
    on: false,
  },
].map((h, i) => ({
  id: h.id,
  name: h.name,
  frequency: h.frequency,
  income_head_id: 10 + h.id,
  income_head: { id: 10 + h.id, name: h.income },
  deposit_head_id: h.dep?.id ?? null,
  deposit_head: h.dep,
  is_waivable: h.w,
  sort_order: i + 1,
  is_active: h.on,
}));

function statement(id: number) {
  const s = STUDENTS.find((x) => x.id === id) ?? STUDENTS[0]!;
  const rows: unknown[] = [];
  const add = (
    h: number,
    name: string,
    month: number,
    charge: number,
    waiver: number,
    dep: unknown,
  ) => {
    const paid = (month > 0 && month <= 7) || h === 4 || h === 5;
    rows.push({
      fee_head_id: h,
      fee_head: name,
      month,
      charge,
      waiver,
      payable: charge - waiver,
      status: paid ? 'paid' : 'due',
      receipt_no: paid ? 900 + month * 20 : null,
      paid_amount: paid ? charge - waiver : 0,
      deposit: dep,
    });
  };
  if (s.class !== 5) {
    for (let m = 1; m <= 12; m++) {
      add(1, 'Tuition Fee', m, 600, 150, null);
      add(2, 'ICT Fee', m, 50, 0, null);
    }
    add(3, 'Exam Fee', 0, 800, 0, BANK);
    add(4, 'Session Fee', 0, 1500, 0, BANK);
    add(5, 'Sports Fee', 0, 300, 0, null);
  }
  return {
    student: { id: s.id, name: s.name, login_id: s.login_id, father_name: s.father_name },
    enrollment: { year: 2026, class: s.class, section: s.section, roll: s.roll },
    rows,
    totals: { waiver: 1800, paid: 5300, due: 3300 },
  };
}

type A = [string, number][];
const rec = (
  no: number,
  name: string,
  cls: number,
  section: string,
  roll: number,
  total: number,
  accounts: A,
  date: string,
  v: number,
) => ({
  id: no,
  receipt_no: no,
  date,
  year: 2026,
  class: cls,
  section,
  roll,
  total,
  student: { id: no - 1283, name, login_id: no },
  accounts: accounts.map(([n, amount]) => ({ id: n === 'Sonali Bank' ? 2 : 1, name: n, amount })),
  voucher_no: `RV-${v}`,
});
export const RECEIPTS = [
  rec(
    1284,
    'Nusrat Jahan',
    7,
    'A',
    12,
    2300,
    [
      ['Cash in hand', 1500],
      ['Sonali Bank', 800],
    ],
    '2026-10-15',
    2291,
  ),
  rec(1283, 'Tanvir Ahmed', 9, 'Science', 4, 1450, [['Cash in hand', 1450]], '2026-10-15', 2290),
  rec(1282, 'Sumaiya Akter', 6, 'B', 21, 650, [['Cash in hand', 650]], '2026-10-15', 2289),
  rec(1281, 'Rakib Hossain', 10, 'Science', 9, 3900, [['Sonali Bank', 3900]], '2026-10-15', 2288),
  rec(1280, 'Farhana Islam', 8, 'A', 3, 1300, [['Cash in hand', 1300]], '2026-10-14', 2285),
  rec(1279, 'Mehedi Hasan', 7, 'B', 17, 650, [['Cash in hand', 650]], '2026-10-14', 2284),
  rec(
    1278,
    'Jannatul Ferdous',
    9,
    'Humanities',
    11,
    2100,
    [['Sonali Bank', 2100]],
    '2026-10-14',
    2282,
  ),
];
const item = (id: number, fee_head: string, month: number, charge: number, waiver: number) => ({
  fee_head_id: id,
  fee_head,
  month,
  charge,
  waiver,
  amount: charge - waiver,
});

const acc = (
  id: number,
  name: string,
  type: string,
  o: {
    code?: string;
    cash?: boolean;
    open?: number;
    on?: boolean;
    bank?: string;
    no?: string;
  } = {},
) => ({
  id,
  code: o.code ?? null,
  name,
  type,
  parent_id: null,
  is_cash_bank: !!o.cash,
  bank_name: o.bank ?? null,
  account_no: o.no ?? null,
  is_active: o.on ?? true,
  opening_balance: o.open ?? 0,
  opening_date: o.open ? '2026-01-01' : null,
});
export const ACC = [
  acc(1, 'Cash in hand', 'asset', { cash: true, open: 25000, code: '101' }),
  acc(2, 'Sonali Bank', 'asset', {
    cash: true,
    open: 412000,
    code: '102',
    bank: 'Sonali Bank, Lalbagh',
  }),
  acc(11, 'Tuition Fees', 'income'),
  acc(12, 'ICT Fees', 'income'),
  acc(13, 'Exam Fees', 'income'),
  acc(14, 'Session Fees', 'income'),
];

const AMOUNTS: Record<number, [number, number, number, number, number]> = {
  6: [550, 50, 800, 1500, 300],
  7: [600, 50, 800, 1500, 300],
  8: [600, 50, 800, 1500, 300],
  9: [800, 50, 1000, 1700, 300],
  10: [850, 50, 1000, 1700, 300],
};
const structures = (year: number) =>
  Object.entries(
    year === 2025 ? { ...AMOUNTS, 4: AMOUNTS[6]!, 5: AMOUNTS[6]! } : year === 2026 ? AMOUNTS : {},
  ).flatMap(([c, a]) =>
    a.map((amount, i) => ({
      id: Number(c) * 10 + i,
      year,
      class: Number(c),
      fee_head_id: i + 1,
      amount,
      fee_head: { id: i + 1, name: HEADS[i]!.name, frequency: HEADS[i]!.frequency },
    })),
  );
const waiver = (
  id: number,
  name: string,
  login: number,
  head: number | null,
  percent: boolean,
  value: number,
  note: string | null,
) => ({
  id,
  student_id: id,
  year: 2026,
  fee_head_id: head,
  percent,
  value,
  note,
  student: { id, name, login_id: login },
  fee_head: head ? { id: head, name: HEADS[head - 1]!.name } : null,
});
const WAIVERS = [
  waiver(1, 'Nusrat Jahan', 267012, 1, true, 25, 'Sibling in Class 9'),
  waiver(2, 'Sabbir Rahman', 268104, null, true, 100, "Teacher's child"),
  waiver(3, 'Mitu Akter', 266121, null, true, 50, 'Approved by head teacher'),
  waiver(4, 'Rakib Hossain', 2610009, 3, false, 200, null),
];
const day = (d: number, total: number) => ({
  date: `2026-10-${String(d).padStart(2, '0')}`,
  total,
});
const SUMMARY = {
  today: 8300,
  month: 84350,
  year: 1543750,
  last_7_days: [
    day(9, 0),
    day(10, 0),
    day(11, 9850),
    day(12, 14200),
    day(13, 11600),
    day(14, 4050),
    day(15, 8300),
  ],
  latest: RECEIPTS.slice(0, 6).map((r) => ({ ...r })),
};
const COLLECTION = {
  from: '2026-01-01',
  to: '2026-10-15',
  total: 1543750,
  count: 1957,
  by_head: [
    [3, 'Exam Fee', 4200, 152800],
    [2, 'ICT Fee', 0, 91350],
    [4, 'Session Fee', 0, 285000],
    [5, 'Sports Fee', 0, 30000],
    [1, 'Tuition Fee', 38400, 984600],
  ].map(([fee_head_id, name, waiver, total]) => ({ fee_head_id, name, count: 1, waiver, total })),
  by_class: [
    [6, 412, 248900],
    [7, 436, 291300],
    [8, 398, 276450],
    [9, 371, 352600],
    [10, 340, 374500],
  ].map(([c, count, total]) => ({ class: c, count, total })),
  by_account: [
    { deposit_head_id: 1, name: 'Cash in hand', total: 612400 },
    { deposit_head_id: 2, name: 'Sonali Bank', total: 931350 },
  ],
  by_day: Array.from({ length: 12 }, (_, i) => ({
    date: `2026-10-${String(i + 4).padStart(2, '0')}`,
    count: i + 2,
    total: 4050 + i * 700,
  })),
};
const owe = (id: number, roll: number, section: string, name: string, w: number, paid: number) => ({
  student_id: id,
  name,
  login_id: id,
  section,
  roll,
  charge: 9100,
  waiver: w,
  paid,
  due: 9100 - w - paid,
});
const OWED = [
  owe(1, 3, 'A', 'Arafat Islam', 0, 5400),
  owe(2, 7, 'A', 'Bristi Rani Das', 0, 7050),
  owe(3, 12, 'A', 'Nusrat Jahan', 1500, 5300),
  owe(4, 15, 'A', 'Imran Khan', 0, 8250),
  owe(5, 4, 'B', 'Lamia Haque', 0, 3100),
  owe(6, 17, 'B', 'Mehedi Hasan', 0, 8250),
  owe(7, 22, 'B', 'Sadia Afrin', 4550, 2275),
];

export type Mode = 'ok' | 'loading' | 'error' | 'empty' | 'none' | 'setup';
export async function mock(page: Page, mode: Mode = 'ok', withBooks = false, off = 0) {
  // 15 October 2026, 10:00 in Dhaka, with time still running.
  await page.addInitScript(() => {
    const Real = Date;
    const off = Real.parse('2026-10-15T10:00:00+06:00') - Real.now();
    class Shifted extends Real {
      constructor(...a: unknown[]) {
        if (a.length === 0) super(Real.now() + off);
        else super(...(a as [number]));
      }
      static override now() {
        return Real.now() + off;
      }
    }
    (window as unknown as { Date: unknown }).Date = Shifted;
  });
  await page.route(/\/api\//, (r) => fail(r, 'Not found', 404));
  await page.route(/\/api\/auth\/sessions\/refresh/, (r) =>
    ok(r, {
      accessToken: 'shots',
      user: { id: 1, role: 'admin', name: 'Mutiur Rahman', username: 'admin' },
    }),
  );
  await page.route(/\/api\/school(\?|$)/, (r) =>
    ok(r, {
      id: 1,
      name: 'Lalbagh Model High School',
      shortName: 'LMHS',
      nameBn: null,
      logo: null,
      headerLogo: null,
      subdomain: null,
      customDomain: null,
      district: 'Dhaka',
      upazila: 'Lalbagh',
      weeklyOffDays: [5, 6],
      classes: CLASSES,
    }),
  );
  const get = (re: RegExp, data: (r: Route) => unknown, empty: unknown = []) =>
    page.route(re, (r) => {
      if (r.request().method() !== 'GET') return ok(r, { id: 1284, receipt_no: 1284 });
      if (mode === 'loading') return new Promise<void>(() => {});
      if (mode === 'error') return fail(r, "The server didn't answer.", 500);
      return ok(
        r,
        mode === 'empty' || (mode === 'setup' && !/acc-heads/.test(r.request().url()))
          ? empty
          : data(r),
      );
    });
  const param = (r: Route, k: string) => new URL(r.request().url()).searchParams.get(k);
  await page.route(/\/api\/students\?/, (r) => {
    const q = (param(r, 'search') ?? '').toLowerCase();
    const roll = Number(param(r, 'roll') ?? 0);
    const levels = (param(r, 'levels') ?? '').split(',').filter(Boolean).map(Number);
    const data = STUDENTS.filter(
      (s) =>
        (!q || s.name.toLowerCase().includes(q)) &&
        (!roll || s.roll === roll) &&
        (!levels.length || levels.includes(s.class)),
    );
    return ok(r, {
      data,
      meta: { total: data.length, filtered: data.length, page: 1, limit: 50, totalPages: 1 },
    });
  });
  await get(/\/api\/fee-heads(\?|$)/, () => HEADS);
  await get(/\/api\/acc-heads(\?|$)/, () => (mode === 'none' ? [] : ACC));
  await get(
    /\/api\/fee-receipts\/statement/,
    (r) => statement(Number(param(r, 'student_id'))),
    null,
  );
  await get(/\/api\/fee-receipts\/\d+$/, (r) => {
    const id = Number(/(\d+)$/.exec(r.request().url())![1]);
    const base = RECEIPTS.find((x) => x.id === id) ?? RECEIPTS[0]!;
    return {
      ...base,
      note: null,
      items: [
        item(3, 'Exam Fee', 0, 800, 0),
        ...[8, 9, 10].flatMap((m) => [
          item(1, 'Tuition Fee', m, 600, 150),
          item(2, 'ICT Fee', m, 50, 0),
        ]),
      ],
    };
  });
  await get(/\/api\/fee-structures\?/, (r) => structures(Number(param(r, 'year'))));
  await get(/\/api\/fee-waivers\?/, () => WAIVERS);
  await get(/\/api\/fee-reports\/summary/, () => SUMMARY, {
    today: 0,
    month: 0,
    year: 0,
    last_7_days: [],
    latest: [],
  });
  await get(/\/api\/fee-reports\/collection\?/, () => COLLECTION, null);
  await get(/\/api\/fee-reports\/dues\?/, (r) => {
    const rows = param(r, 'class') === '7' ? OWED : [];
    return { rows, total_due: rows.reduce((n, x) => n + x.due, 0) };
  });
  await page.route(/\/api\/fee-receipts\/\d+\/pdf/, (r) =>
    r.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' }),
  );
  await get(/\/api\/fee-receipts(\?|$)/, (r) => {
    const no = Number(param(r, 'receipt_no') ?? 0);
    return RECEIPTS.filter((x) => !no || x.receipt_no === no);
  });
  if (withBooks) await books(page, mode, off);
}

export const LAPTOP = { width: 1440, height: 900 };
export const TABLET = { width: 834, height: 1112 };
export const PHONE = { width: 390, height: 844 };
const DIR = 'test-results/shots';
export const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(700);
  await page
    .screenshot({ path: `${DIR}/${name}.png`, timeout: 15_000 })
    .catch((e) => console.log('SHOTFAIL', name, String(e).slice(0, 200)));
};
export const t = (p: Promise<unknown>) =>
  p.catch((e) => console.log('STEPFAIL', String(e).slice(0, 300)));
export async function open(
  page: Page,
  path: string,
  size: { width: number; height: number },
  mode: Mode = 'ok',
  off = 0,
) {
  await page.setViewportSize(size);
  await mock(page, mode, path.startsWith('/accounts'), off);
  page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 300)));
  await page.goto(path);
  await page
    .getByTestId('navbar')
    .first()
    .waitFor({ timeout: 45_000 })
    .catch(() => console.log('NONAV', path));
  await page.waitForTimeout(1500);
}
