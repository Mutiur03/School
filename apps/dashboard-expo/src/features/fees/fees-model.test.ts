/**
 * Fee page logic: picking installments, integer totals per destination account, the receipt
 * payload (items only), structure and waiver inputs, the picker filter, and the single-flight
 * guard behind Collect.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DueRow } from '@/lib/api/fees';
import { receiptBody, structureBody, waiverBody } from '@/lib/api/fees';
import { fromPaisaInt, toPaisa } from '@/lib/money/money';
import { createSingleFlight } from '@/features/admin/single-flight';
import {
  andList,
  barDay,
  barHeights,
  dayHeading,
  destinationText,
  dueMonth,
  feeLines,
  finderQuery,
  monthRange,
  receiptDays,
  receivedIn,
  settledSummary,
  settledTitle,
  splitDues,
  collectionSummary,
  dueKey,
  feeYears,
  monthLabel,
  receiptInput,
  retainDue,
  setupProgress,
  shortMoney,
  structureChanges,
  structureItems,
  toggleGroup,
  toggleKey,
  waiverInput,
  waiverPreview,
  waiverValueLabel,
  yearTotal,
} from './model';

const P = fromPaisaInt;
const row = (over: Partial<DueRow>): DueRow => ({
  fee_head_id: 1,
  fee_head: 'Tuition',
  month: 1,
  charge: toPaisa(500),
  waiver: P(0),
  payable: toPaisa(500),
  status: 'due',
  receipt_no: null,
  paid_amount: P(0),
  deposit: null,
  ...over,
});

const rows: DueRow[] = [
  row({ month: 1, status: 'paid', receipt_no: 3 }),
  row({ month: 2, payable: toPaisa(0.1) }),
  row({ month: 3, payable: toPaisa(0.2) }),
  row({ month: 4, status: 'waived', payable: P(0) }),
  row({
    fee_head_id: 2,
    fee_head: 'Admission',
    month: 0,
    payable: toPaisa(1000.05),
    deposit: { id: 9, name: 'Sonali Bank' },
  }),
];

describe('collect fees selection', () => {
  it('toggles one fee, and a whole group on or off', () => {
    let s = toggleKey(new Set(), '1:2');
    assert.deepEqual([...s], ['1:2']);
    s = toggleKey(s, '1:2');
    assert.equal(s.size, 0);
    const { now, later } = splitDues(rows, 2);
    const some = toggleGroup(new Set(['1:3']), now);
    assert.deepEqual([...some].sort(), ['1:2', '1:3', '2:0']);
    // untick only this group; the later month stays
    assert.deepEqual([...toggleGroup(some, now)], ['1:3']);
    assert.deepEqual([...toggleGroup(new Set(['1:2']), now)].sort(), ['1:2', '2:0']);
    assert.deepEqual(later.map(dueKey), ['1:3']);
  });

  it('splits the statement into due now, later and settled', () => {
    const g = splitDues(rows, 2);
    assert.deepEqual(g.now.map(dueKey), ['2:0', '1:2']);
    assert.deepEqual(g.settled.map(dueKey), ['1:1', '1:4']);
    assert.equal(settledTitle(g.settled), '1 paid, 1 waived');
    assert.equal(settledSummary(g.settled), 'January, April');
    const oct = new Date(2026, 9, 15);
    assert.equal(dueMonth(2026, oct), 10);
    assert.equal(dueMonth(2025, oct), 12);
    assert.equal(dueMonth(2027, oct), 0);
  });

  it('writes months as ranges and one line per fee', () => {
    assert.equal(monthRange([10, 8, 9]), 'Aug to Oct');
    assert.equal(monthRange([1, 3, 4, 5]), 'Jan, Mar to May');
    assert.equal(monthRange([11, 12], true), 'November and December');
    const lines = feeLines(rows.filter((r) => r.status === 'due'));
    assert.deepEqual(
      lines.map((l) => [l.label, l.amount]),
      [
        ['Tuition, Feb and Mar', 30],
        ['Admission', 100005],
      ],
    );
  });

  it('ignores picks on paid/waived rows and drops them after a reload', () => {
    const c = collectionSummary(rows, new Set(['1:1', '1:4', '1:2']), null);
    assert.deepEqual(c.picked.map(dueKey), ['1:2']);
    const reloaded = rows.map((r) => (r.month === 2 ? { ...r, status: 'paid' as const } : r));
    assert.deepEqual([...retainDue(new Set(['1:2', '1:3']), reloaded)], ['1:3']);
  });

  it('totals in paisa: 0.10 + 0.20 + 1000.05 = 1000.35 exactly', () => {
    const c = collectionSummary(rows, new Set(['1:2', '1:3', '2:0']), { id: 3, name: 'Cash' });
    assert.equal(c.total, 100035);
    assert.equal(c.needsPayHead, true);
    assert.deepEqual(
      c.destinations.map((d) => [d.id, d.name, d.amount]),
      [
        [3, 'Cash', 30],
        [9, 'Sonali Bank', 100005],
      ],
    );
    assert.equal(c.issue, null);
  });

  it('needs a pay head only when a picked fee has no fixed account', () => {
    const fixed = collectionSummary(rows, new Set(['2:0']), null);
    assert.equal(fixed.needsPayHead, false);
    assert.equal(fixed.issue, null);
    const open = collectionSummary(rows, new Set(['1:2']), null);
    assert.equal(open.issue, 'Pick where the money goes');
    assert.equal(open.destinations[0]!.name, 'Not picked yet');
    assert.equal(collectionSummary(rows, new Set(), null).issue, 'Tick the fees being paid');
  });

  it('receipt payload: items only, pay_head_id only when needed', () => {
    const c = collectionSummary(rows, new Set(['1:2', '2:0']), { id: 3, name: 'Cash' });
    const input = receiptInput({
      studentId: 7,
      year: 2026,
      date: '2026-10-19',
      payHeadId: 3,
      note: ' ',
      collection: c,
    });
    assert.deepEqual(receiptBody(input), {
      student_id: 7,
      year: 2026,
      date: '2026-10-19',
      pay_head_id: 3,
      items: [
        { fee_head_id: 1, month: 2 },
        { fee_head_id: 2, month: 0 },
      ],
    });
    const only = collectionSummary(rows, new Set(['2:0']), { id: 3, name: 'Cash' });
    const body = receiptBody(
      receiptInput({
        studentId: 7,
        year: 2026,
        date: '2026-10-19',
        payHeadId: 3,
        note: 'x',
        collection: only,
      }),
    );
    assert.equal('pay_head_id' in body, false);
    assert.equal(body.note, 'x');
    for (const k of ['amount', 'total', 'payable', 'school_id']) assert.equal(k in body, false);
  });

  it('says what each account gets', () => {
    const c = collectionSummary(rows, new Set(['1:2', '2:0']), { id: 3, name: 'Cash' });
    assert.equal(destinationText(c.destinations), 'Cash gets 0.10 and Sonali Bank gets 1,000.05');
    assert.equal(destinationText([]), '');
  });
});

describe('receipts', () => {
  const r = (id: number, date: string, taka: number, accounts: [string, number][]) => ({
    id,
    receipt_no: id,
    date,
    year: 2026,
    class: 7,
    section: 'A',
    roll: 1,
    total: toPaisa(taka),
    student: null,
    accounts: accounts.map(([name, a], i) => ({ id: i + 1, name, amount: toPaisa(a) })),
    voucher_no: `RV-${id}`,
  });

  it('groups by day with exact totals, in the order they came', () => {
    const days = receiptDays([
      r(3, '2026-10-15', 0.1, [['Cash', 0.1]]),
      r(2, '2026-10-15', 0.2, [['Cash', 0.2]]),
      r(1, '2026-10-14', 5, [['Cash', 5]]),
    ]);
    assert.deepEqual(
      days.map((d) => [d.date, d.rows.length, d.total]),
      [
        ['2026-10-15', 2, 30],
        ['2026-10-14', 1, 500],
      ],
    );
  });

  it('names the day', () => {
    assert.equal(dayHeading('2026-10-15', '2026-10-15'), 'Today, 15 October');
    assert.equal(dayHeading('2026-10-14', '2026-10-15'), 'Wed 14 October');
    assert.equal(dayHeading('2025-12-31', '2026-10-15'), 'Wed 31 December 2025');
  });

  it('names the account, with amounts only when the money was split', () => {
    assert.equal(receivedIn(r(1, '2026-10-15', 5, [['Cash', 5]]).accounts), 'Cash');
    assert.equal(
      receivedIn(
        r(1, '2026-10-15', 7, [
          ['Cash', 5],
          ['Bank', 2],
        ]).accounts,
      ),
      'Cash 5.00 and Bank 2.00',
    );
  });
});

describe('student finder', () => {
  it('a number is a roll once a class is picked; text needs two letters', () => {
    assert.equal(finderQuery('', null), null);
    assert.equal(finderQuery('12', null), null);
    assert.equal(finderQuery('n', null), null);
    assert.deepEqual(finderQuery('12', 7), { roll: 12 });
    assert.deepEqual(finderQuery('', 0), {});
    assert.deepEqual(finderQuery(' nusrat ', null), { search: 'nusrat' });
    assert.deepEqual(finderQuery('01711', 7), { search: '01711' });
  });
});

describe('fee structure', () => {
  const heads = [
    { id: 1, name: 'Tuition' },
    { id: 2, name: 'Exam' },
    { id: 3, name: 'Lab' },
    { id: 4, name: 'Sports' },
  ];
  it('blank = not charged; exact paisa; errors per head', () => {
    const r = structureItems(heads, { 1: '1200.5', 2: '', 3: '0', 4: '1.234' });
    assert.deepEqual(r.items, [{ fee_head_id: 1, amount: 120050 }]);
    assert.match(r.errors[3]!, /more than zero/);
    assert.match(r.errors[4]!, /2 decimal/);
    assert.equal(r.errors[2], undefined);
  });
  it('the PUT body carries two-decimal taka', () => {
    const { items } = structureItems(heads, { 1: '0.1', 2: '0.2', 3: '1,23,456.78' });
    assert.deepEqual(structureBody({ year: 2026, cls: 8, items }).items, [
      { fee_head_id: 1, amount: 0.1 },
      { fee_head_id: 2, amount: 0.2 },
      { fee_head_id: 3, amount: 123456.78 },
    ]);
  });
  it('counts the fees that differ from what is saved', () => {
    const saved = [
      { fee_head_id: 1, amount: P(120050) },
      { fee_head_id: 2, amount: P(500) },
    ];
    assert.equal(structureChanges(saved, saved), 0);
    assert.equal(structureChanges(saved, [{ fee_head_id: 1, amount: P(120051) }]), 2);
    assert.equal(structureChanges([], saved), 2);
  });
  it('a year is twelve times a monthly fee', () => {
    assert.equal(
      yearTotal([
        { frequency: 'monthly', amount: P(60010) },
        { frequency: 'once', amount: P(80000) },
      ]),
      800120,
    );
  });
  it('lists names in a sentence', () => {
    assert.equal(andList(['A']), 'A');
    assert.equal(andList(['A', 'B', 'C']), 'A, B and C');
  });
});

describe('setting up fees', () => {
  const none = {
    accounts: false,
    heads: false,
    structure: false,
    waivers: false,
    collect: false,
  };
  it('goes in order and never waits for waivers', () => {
    assert.deepEqual(setupProgress(none), { done: 0, next: 'accounts' });
    assert.deepEqual(setupProgress({ ...none, accounts: true }), { done: 1, next: 'heads' });
    assert.deepEqual(setupProgress({ ...none, accounts: true, heads: true, structure: true }), {
      done: 3,
      next: 'collect',
    });
  });
});

describe('waivers', () => {
  it('percent: ≤ 100 with two decimals', () => {
    const r = waiverInput({
      studentId: 7,
      year: 2026,
      feeHeadId: null,
      percent: true,
      value: '12.5',
      note: '',
    });
    assert.ok(r.ok);
    assert.deepEqual(waiverBody(r.input), {
      student_id: 7,
      year: 2026,
      percent: true,
      value: 12.5,
    });
    const over = waiverInput({
      studentId: 7,
      year: 2026,
      feeHeadId: null,
      percent: true,
      value: '101',
      note: '',
    });
    assert.deepEqual(over, { ok: false, error: 'Percent cannot exceed 100' });
  });
  it('fixed amount, head and note', () => {
    const r = waiverInput({
      studentId: 7,
      year: 2026,
      feeHeadId: 2,
      percent: false,
      value: '250.75',
      note: ' orphan ',
    });
    assert.ok(r.ok);
    assert.deepEqual(waiverBody(r.input), {
      student_id: 7,
      year: 2026,
      fee_head_id: 2,
      percent: false,
      value: 250.75,
      note: 'orphan',
    });
  });
  it('rejects missing student / blank / bad amounts', () => {
    assert.deepEqual(
      waiverInput({
        studentId: null,
        year: 2026,
        feeHeadId: null,
        percent: false,
        value: '5',
        note: '',
      }),
      { ok: false, error: 'Pick a student' },
    );
    assert.deepEqual(
      waiverInput({
        studentId: 1,
        year: 2026,
        feeHeadId: null,
        percent: false,
        value: '',
        note: '',
      }),
      { ok: false, error: 'Enter a waiver amount' },
    );
    const r = waiverInput({
      studentId: 1,
      year: 2026,
      feeHeadId: null,
      percent: false,
      value: '0.001',
      note: '',
    });
    assert.ok(!r.ok && /2 decimal/.test(r.error));
  });
  it('labels', () => {
    assert.equal(waiverValueLabel({ percent: true, value: P(1250) }), '12.50%');
    assert.equal(waiverValueLabel({ percent: true, value: P(10000) }), '100%');
    assert.equal(waiverValueLabel({ percent: false, value: P(123450) }), '1,234.50');
  });
});

describe('waiver preview', () => {
  const month = (m: number, over: Partial<DueRow> = {}) =>
    row({ month: m, charge: P(60000), payable: P(60000), ...over });
  const st = [
    month(1),
    month(2),
    row({ fee_head_id: 2, fee_head: 'Exam', month: 0, charge: P(80000) }),
    row({ fee_head_id: 3, fee_head: 'Session', month: 0, charge: P(150000) }),
  ];
  const waivable = new Set([1, 2]);

  it('one fee: before and after, each month', () => {
    assert.equal(
      waiverPreview({
        rows: st,
        waivable,
        next: { fee_head_id: 1, percent: true, value: P(2500) },
      }),
      'Tuition goes from 600.00 to 450.00 each month.',
    );
  });
  it('all fees: the year, leaving out fees everyone pays in full', () => {
    assert.equal(
      waiverPreview({
        rows: st,
        waivable,
        next: { fee_head_id: null, percent: true, value: P(5000) },
      }),
      'Fees for the year go from 2,000.00 to 1,000.00.',
    );
  });
  it('editing takes the old cut out first, and never goes below zero', () => {
    const rows = [month(1, { waiver: P(15000) })];
    const old = { fee_head_id: 1, percent: true, value: P(2500) };
    assert.equal(
      waiverPreview({
        rows,
        waivable,
        old,
        next: { fee_head_id: 1, percent: false, value: P(70000) },
      }),
      'Tuition goes from 600.00 to 0.00 each month.',
    );
  });
  it('null when the class is not charged the fee', () => {
    assert.equal(
      waiverPreview({ rows: st, waivable, next: { fee_head_id: 9, percent: true, value: P(1) } }),
      null,
    );
  });
});

describe('years, months, bars', () => {
  it('years and months', () => {
    assert.deepEqual(feeYears(2026), [2027, 2026, 2025, 2024]);
    assert.equal(monthLabel(0), 'One-off');
    assert.equal(monthLabel(12), 'Dec');
  });
  it('bar labels', () => {
    assert.equal(barDay('2026-10-15', '2026-10-15'), 'Today');
    assert.equal(barDay('2026-10-09', '2026-10-15'), 'Fri 9');
    assert.equal(shortMoney(P(1420000)), '14,200');
    assert.equal(shortMoney(P(1420050)), '14,200.50');
  });
  it('bar heights', () => {
    assert.deepEqual(
      barHeights([{ total: P(0) }, { total: P(50) }, { total: P(100) }]),
      [2, 50, 100],
    );
    assert.deepEqual(barHeights([]), []);
  });
});

describe('single flight (double-submit guard)', () => {
  it('a second call while the first is pending does not run', async () => {
    const f = createSingleFlight();
    let calls = 0;
    let release!: () => void;
    const first = f.run(
      () =>
        new Promise<string>((r) => {
          calls++;
          release = () => r('done');
        }),
    );
    const second = await f.run(async () => {
      calls++;
      return 'again';
    });
    assert.equal(second, undefined);
    assert.equal(f.busy, true);
    release();
    assert.equal(await first, 'done');
    assert.equal(calls, 1);
    assert.equal(f.busy, false);
    assert.equal(await f.run(async () => 'next'), 'next');
  });
  it('releases after a failure', async () => {
    const f = createSingleFlight();
    await assert.rejects(
      f.run(async () => {
        throw new Error('409');
      }),
    );
    assert.equal(f.busy, false);
  });
});
