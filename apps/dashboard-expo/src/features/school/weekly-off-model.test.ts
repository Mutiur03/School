import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classesRunText,
  isOffDate,
  joinDays,
  nextSchoolDay,
  offDaysText,
  sameDays,
  toggleDay,
  WEEKDAY_SHORT,
} from './weekly-off-model';

describe('weekly off days', () => {
  it('names the off days in calendar order', () => {
    assert.equal(joinDays([6, 5]), 'Friday and Saturday');
    assert.equal(joinDays([5]), 'Friday');
    assert.equal(joinDays([0, 5, 6]), 'Sunday, Friday and Saturday');
    assert.equal(offDaysText([]), 'No weekly off day');
    assert.deepEqual(WEEKDAY_SHORT, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  });

  it('says when classes run', () => {
    assert.equal(classesRunText([5, 6]), 'Classes run Sunday to Thursday.');
    assert.equal(classesRunText([5]), 'Classes run Saturday to Thursday.');
    assert.equal(classesRunText([]), 'Classes run every day of the week.');
    assert.equal(classesRunText([0, 1, 2, 3, 4, 5, 6]), 'Keep at least one school day.');
    assert.equal(
      classesRunText([1, 5]),
      'Classes run on Saturday, Sunday, Tuesday, Wednesday and Thursday.',
    );
  });

  it('finds off dates and the next school day', () => {
    assert.equal(isOffDate('2026-12-11', [5, 6]), true); // Friday
    assert.equal(isOffDate('2026-12-13', [5, 6]), false); // Sunday
    assert.equal(isOffDate('bad', [5, 6]), false);
    assert.equal(nextSchoolDay('2026-12-11', [5, 6]), 'Sunday');
    assert.equal(nextSchoolDay('2026-12-12', [5, 6]), 'Sunday');
    assert.equal(nextSchoolDay('2026-12-13', [5, 6]), 'Monday');
    assert.equal(nextSchoolDay('2026-12-12', [0, 1, 2, 3, 4, 5, 6]), null);
  });

  it('toggles a day and keeps the list sorted', () => {
    assert.deepEqual(toggleDay([5, 6], 0), [0, 5, 6]);
    assert.deepEqual(toggleDay([0, 5, 6], 5), [0, 6]);
    assert.deepEqual(toggleDay([], 3), [3]);
  });

  it('compares off day lists in any order', () => {
    assert.equal(sameDays([5, 6], [6, 5]), true);
    assert.equal(sameDays([5, 6], [5]), false);
    assert.equal(sameDays([5, 6], [5, 0]), false);
  });
});
