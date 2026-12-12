import {
  DEFAULT_WEEKLY_OFF_DAYS,
  isWeeklyOffDay,
  schoolSettingsSchema,
  weekdayOf,
} from '@school/shared-schemas';
import { weeklyOffDaysOfMonth } from '../attendance/attendance-sheet/attendance-sheet.renderer.js';

describe('schoolSettingsSchema', () => {
  it('sorts the days and allows none', () => {
    expect(schoolSettingsSchema.parse({ weeklyOffDays: [6, 0, 5] })).toEqual({
      weeklyOffDays: [0, 5, 6],
    });
    expect(schoolSettingsSchema.parse({ weeklyOffDays: [] })).toEqual({ weeklyOffDays: [] });
  });

  it.each([
    [{ weeklyOffDays: [0, 1, 2, 3, 4, 5, 6] }, 'Keep at least one school day'],
    [{ weeklyOffDays: [5, 5] }, 'Each day can be picked once'],
    [{ weeklyOffDays: [7] }, ''],
    [{ weeklyOffDays: [2.5] }, ''],
    [{ weeklyOffDays: [5], extra: true }, ''],
    [{}, ''],
  ])('rejects %j', (body, message) => {
    const r = schoolSettingsSchema.safeParse(body);
    expect(r.success).toBe(false);
    if (message) expect(r.error?.issues[0]?.message).toBe(message);
  });
});

describe('weekday helpers', () => {
  it('defaults to Friday and Saturday', () => {
    expect(DEFAULT_WEEKLY_OFF_DAYS).toEqual([5, 6]);
  });

  it('reads the weekday of a calendar date regardless of the server time zone', () => {
    expect(weekdayOf('2026-12-11')).toBe(5); // Friday
    expect(weekdayOf('2026-12-13')).toBe(0); // Sunday
    expect(weekdayOf('not a date')).toBe(-1);
    expect(isWeeklyOffDay('2026-12-12', [5, 6])).toBe(true);
    expect(isWeeklyOffDay('2026-12-13', [5, 6])).toBe(false);
    expect(isWeeklyOffDay('nope', [5, 6])).toBe(false);
  });

  it('lists the off days of a month for the attendance sheet', () => {
    // December 2026: Fridays 4, 11, 18, 25; Saturdays 5, 12, 19, 26
    expect(weeklyOffDaysOfMonth(2026, 12, [5, 6])).toEqual([4, 5, 11, 12, 18, 19, 25, 26]);
    expect(weeklyOffDaysOfMonth(2026, 2, [0])).toEqual([1, 8, 15, 22]);
    expect(weeklyOffDaysOfMonth(2026, 12, [])).toEqual([]);
  });
});
