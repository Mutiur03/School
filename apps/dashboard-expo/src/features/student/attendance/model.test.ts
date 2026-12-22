import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StudentAttendanceDay } from '@/lib/api';
import { cellKind, daysText, inMonth, missedDays, sumDays, yearMonths } from './model';

const day = (date: string, status: StudentAttendanceDay['status']) => ({ id: 0, date, status });
const records = [
  day('2026-11-30', 'present'),
  day('2026-12-01', 'present'),
  day('2026-12-08', 'absent'),
  day('2026-12-20', 'run-awayed'),
  day('2026-12-21', 'present'),
];

describe('student attendance', () => {
  it('sums a month like the server (present over marked days)', () => {
    const s = sumDays(inMonth(records, 2026, 11));
    assert.deepEqual(s, { present: 2, absent: 1, ranAway: 1, total: 4, rate: 50 });
    assert.equal(daysText(s), '2 of 4 school days');
    assert.equal(sumDays([]).rate, null);
  });

  it('lists the days missed, latest first', () => {
    assert.deepEqual(
      missedDays(records).map((d) => [d.label, d.ranAway]),
      [
        ['Sunday 20', true],
        ['Tuesday 8', false],
      ],
    );
  });

  it('a mark wins over a holiday, a holiday over an off day', () => {
    const marked = new Map(records.map((r) => [r.date, r.status]));
    const holidays = [
      { id: 1, title: 'A', start_date: '2026-12-25', end_date: '2026-12-25', is_optional: false },
      { id: 2, title: 'B', start_date: '2026-12-08', end_date: '2026-12-08', is_optional: false },
      { id: 3, title: 'C', start_date: '2026-12-10', end_date: '2026-12-10', is_optional: true },
    ];
    const kind = (d: string) => cellKind(d, marked, holidays, [5, 6]);
    assert.equal(kind('2026-12-08'), 'absent');
    assert.equal(kind('2026-12-20'), 'ranAway');
    assert.equal(kind('2026-12-25'), 'holiday');
    assert.equal(kind('2026-12-26'), 'off');
    assert.equal(kind('2026-12-10'), 'none');
  });

  it('shows the months up to this one, all twelve for an earlier year', () => {
    const now = new Date(2026, 11, 22);
    const months = yearMonths({ records }, 2026, now);
    assert.equal(months.length, 12);
    assert.deepEqual(months[10], { month: 10, rate: 100 });
    assert.deepEqual(months[0], { month: 0, rate: null });
    assert.equal(yearMonths({ records }, 2026, new Date(2026, 1, 3)).length, 2);
    assert.equal(yearMonths({ records }, 2025, now).length, 12);
  });
});
