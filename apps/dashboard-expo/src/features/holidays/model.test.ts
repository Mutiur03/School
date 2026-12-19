import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Holiday } from '@/lib/api';
import {
  byMonth,
  holidaysInMonth,
  nextYearDates,
  nowOrNext,
  offDaysInYear,
  offDaysPlural,
  offDaysShort,
  offLine,
  schoolDaysInMonth,
  schoolDaysOff,
  shortDay,
  yearSchoolDaysOff,
} from './model';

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

describe('redesign helpers', () => {
  const OFF = [5, 6];
  it('counts school days off inside a range', () => {
    const h = { start_date: '2026-03-17', end_date: '2026-03-25' };
    assert.equal(schoolDaysOff(h, OFF), 7);
    assert.equal(offLine(h, OFF), '9 days · 7 school days off');
    assert.equal(
      offLine({ start_date: '2026-03-20', end_date: '2026-03-20' }, OFF),
      'Weekly off day already',
    );
  });
  it('counts weekly off days in a year', () => {
    assert.equal(offDaysInYear(2026, OFF), 104);
    assert.equal(offDaysPlural(OFF), 'Fridays and Saturdays');
    assert.equal(offDaysShort(OFF), 'Fri/Sat');
  });
  it('counts distinct school days off in the year', () => {
    const list = [
      hol({ start_date: '2026-03-17', end_date: '2026-03-25' }),
      hol({ id: 2, start_date: '2026-03-24', end_date: '2026-03-26' }),
    ];
    assert.equal(yearSchoolDaysOff(list, 2026, OFF), 8);
  });
  it('moves a holiday to next year', () => {
    assert.deepEqual(nextYearDates({ start_date: '2028-02-29', end_date: '2028-03-01' }), {
      start_date: '2029-02-28',
      end_date: '2029-03-01',
    });
  });
  it('formats short days and groups by month', () => {
    assert.equal(shortDay('2026-12-24'), 'Thu 24 Dec');
    const g = byMonth([
      hol({ start_date: '2026-03-01' }),
      hol({ start_date: '2026-03-09' }),
      hol({ start_date: '2026-05-01' }),
    ]);
    assert.deepEqual(
      g.map((x) => [x.month, x.items.length]),
      [
        [2, 2],
        [4, 1],
      ],
    );
  });
  it('finds the holiday on today or the next one', () => {
    const list = [
      hol({ id: 1, title: 'Winter', start_date: '2026-12-20', end_date: '2026-12-31' }),
      hol({ id: 2, title: 'Christmas', start_date: '2026-12-25', end_date: '2026-12-25' }),
    ];
    assert.equal(nowOrNext(list, '2026-12-22')?.holiday.title, 'Winter');
    assert.equal(nowOrNext(list, '2026-12-18')?.now, false);
  });
});
