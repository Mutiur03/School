/**
 * The laptop Holidays page's right column (holidays and events mockup): the holidays in the month
 * the calendar shows ("This month"), as compact rows, and how many school days that month has:
 * "31 days − 8 Fridays and Saturdays − 11 holiday days".
 */
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { MONTHS } from '@/features/student/format';
import type { Holiday } from '@/lib/api';
import { HolidayRow } from './HolidayList';
import { holidaysInMonth, offDaysPlural, schoolDaysInMonth } from './model';

export function MonthHolidays({
  holidays,
  year,
  month,
  current,
  today,
  offDays,
  onEdit,
  onDelete,
}: {
  holidays: readonly Holiday[];
  year: number;
  month: number;
  /** True when the calendar shows today's month, so the heading can say "This month". */
  current: boolean;
  today: string;
  offDays: readonly number[];
  onEdit: (holiday: Holiday) => void;
  onDelete: (holiday: Holiday) => void;
}) {
  const list = holidaysInMonth(holidays, year, month);
  return (
    <View
      accessibilityLabel={`Holidays in ${MONTHS[month]} ${year}`}
      className="border-border bg-card overflow-hidden rounded-xl border"
      testID="month-holidays"
    >
      <Text weight="bold" accessibilityRole="header" className="px-4 pb-1.5 pt-3.5 text-[15px]">
        {current ? 'This month' : `${MONTHS[month]} ${year}`}
      </Text>
      {list.length === 0 ? (
        <Text size="sm" color="mutedForeground" className="px-4 pb-4">
          No holidays this month.
        </Text>
      ) : (
        list.map((h) => (
          <HolidayRow
            key={h.id}
            h={h}
            today={today}
            offDays={offDays}
            compact
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))
      )}
    </View>
  );
}

export function SchoolDays({
  holidays,
  year,
  month,
  offDays,
}: {
  holidays: readonly Holiday[];
  year: number;
  month: number;
  offDays: readonly number[];
}) {
  const last = new Date(year, month + 1, 0).getDate();
  let off = 0;
  for (let d = 1; d <= last; d++) if (offDays.includes(new Date(year, month, d).getDay())) off++;
  const school = schoolDaysInMonth(holidays, year, month, offDays);
  const holidayDays = last - off - school;
  return (
    <View
      className="border-border bg-card gap-1 rounded-xl border px-4 py-3.5"
      testID="school-days"
    >
      <Text weight="bold" accessibilityRole="header" className="text-[15px]">
        School days in {MONTHS[month]}
      </Text>
      <Text weight="bold" tabular className="text-[28px] leading-[34px]">
        {school}
      </Text>
      <Text tabular className="text-[13px] leading-[18px] text-slate-500">
        {last} days − {off} {offDaysPlural(offDays) || 'off days'} − {holidayDays} holiday{' '}
        {holidayDays === 1 ? 'day' : 'days'}
      </Text>
    </View>
  );
}
