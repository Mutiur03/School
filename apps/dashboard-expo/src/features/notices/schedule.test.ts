import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clampTime,
  clockText,
  fromClock,
  minTime,
  monthGrid,
  monthOf,
  setPm,
  shiftMonth,
  stepHour,
  stepMinute,
  toClock,
} from './schedule-model';

describe('month grid', () => {
  it('covers the month in whole Sunday-first weeks', () => {
    const weeks = monthGrid({ year: 2026, month: 11 }); // December 2026 starts on a Tuesday
    assert.equal(weeks.length, 5);
    assert.ok(weeks.every((w) => w.length === 7));
    assert.deepEqual(
      weeks[0]!.map((d) => [d.ymd, d.inMonth]),
      [
        ['2026-11-29', false],
        ['2026-11-30', false],
        ['2026-12-01', true],
        ['2026-12-02', true],
        ['2026-12-03', true],
        ['2026-12-04', true],
        ['2026-12-05', true],
      ],
    );
    assert.equal(weeks.flat().filter((d) => d.inMonth).length, 31);
  });
  it('a month that needs six weeks gets six', () => {
    assert.equal(monthGrid({ year: 2026, month: 7 }).length, 6); // August 2026: 31 days from a Saturday
  });
  it('steps months across the year', () => {
    assert.deepEqual(shiftMonth({ year: 2026, month: 11 }, 1), { year: 2027, month: 0 });
    assert.deepEqual(shiftMonth({ year: 2026, month: 0 }, -1), { year: 2025, month: 11 });
    assert.deepEqual(monthOf('2026-07-04'), { year: 2026, month: 6 });
  });
});

describe('earliest time', () => {
  const now = new Date('2026-12-12T14:30:00+06:00');
  it('is a minute from now today and open on other days', () => {
    assert.equal(minTime('2026-12-12', '2026-12-12', now), '14:31');
    assert.equal(minTime('2026-12-13', '2026-12-12', now), '00:00');
    assert.equal(
      minTime('2026-12-12', '2026-12-12', new Date('2026-12-12T23:59:30+06:00')),
      '23:59',
    );
  });
  it('clamps an earlier time up to it', () => {
    assert.equal(clampTime('08:00', '14:31'), '14:31');
    assert.equal(clampTime('16:00', '14:31'), '16:00');
  });
});

describe('clock', () => {
  it('reads and writes 24-hour times', () => {
    assert.deepEqual(toClock('00:30'), { hour: 12, minute: 30, pm: false });
    assert.deepEqual(toClock('12:00'), { hour: 12, minute: 0, pm: true });
    assert.deepEqual(toClock('18:45'), { hour: 6, minute: 45, pm: true });
    for (const t of ['00:00', '07:05', '12:00', '12:59', '23:59'])
      assert.equal(fromClock(toClock(t)), t);
    assert.equal(clockText('08:00'), '8:00 AM');
    assert.equal(clockText('00:30'), '12:30 AM');
    assert.equal(clockText('13:05'), '1:05 PM');
  });
  it('hours wrap 12 to 1 and keep AM / PM', () => {
    assert.equal(stepHour('11:00', 1), '00:00'); // 11 AM → 12 AM
    assert.equal(stepHour('12:00', 1), '13:00'); // 12 PM → 1 PM
    assert.equal(stepHour('13:00', -1), '12:00');
    assert.equal(stepHour('01:00', -1), '00:00');
    assert.equal(stepHour('23:10', 1), '12:10'); // 11 PM → 12 PM
  });
  it('minutes go in fives and wrap inside the hour', () => {
    assert.equal(stepMinute('08:00', 1), '08:05');
    assert.equal(stepMinute('08:55', 1), '08:00');
    assert.equal(stepMinute('08:00', -1), '08:55');
    assert.equal(stepMinute('08:03', 1), '08:05'); // snaps to the grid
    assert.equal(stepMinute('08:03', -1), '08:00');
  });
  it('switches AM / PM without moving the hour', () => {
    assert.equal(setPm('08:15', true), '20:15');
    assert.equal(setPm('20:15', false), '08:15');
    assert.equal(setPm('12:00', false), '00:00');
  });
});
