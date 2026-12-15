import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Holiday } from '@/lib/api';
import { holidaysInMonth, schoolDaysInMonth } from './model';

const hol = (over: Partial<Holiday>): Holiday => ({
  id: 1,
  title: 'Holiday',
  start_date: '2026-12-16',
  end_date: '2026-12-16',
  description: '',
  is_optional: false,
  ...over,
});

describe('holidaysInMonth', () => {
  it('keeps holidays that touch the month, earliest first', () => {
    const list = [
      hol({ id: 1, title: 'Christmas Day', start_date: '2026-12-25', end_date: '2026-12-25' }),
      hol({ id: 2, title: 'Victory Day', start_date: '2026-12-16', end_date: '2026-12-16' }),
      hol({ id: 3, title: 'Winter break', start_date: '2026-11-28', end_date: '2026-12-02' }),
      hol({ id: 4, title: 'New year', start_date: '2027-01-01', end_date: '2027-01-01' }),
    ];
    assert.deepEqual(
      holidaysInMonth(list, 2026, 11).map((h) => h.title),
      ['Winter break', 'Victory Day', 'Christmas Day'],
    );
    assert.deepEqual(holidaysInMonth(list, 2026, 9), []);
  });
});

describe('schoolDaysInMonth', () => {
  it('leaves out weekly off days and holidays', () => {
    // December 2026: 31 days, 4 Fridays and 4 Saturdays (Fri 4 … Sat 26).
    assert.equal(schoolDaysInMonth([], 2026, 11, [5, 6]), 23);
    // Victory Day (Wed) and Christmas Day (Fri, already off) leave out one more day.
    const list = [
      hol({ start_date: '2026-12-16', end_date: '2026-12-16' }),
      hol({ id: 2, start_date: '2026-12-25', end_date: '2026-12-25' }),
    ];
    assert.equal(schoolDaysInMonth(list, 2026, 11, [5, 6]), 22);
  });

  it('counts every day when there is no off day or holiday', () => {
    assert.equal(schoolDaysInMonth([], 2026, 1, []), 28);
  });
});
