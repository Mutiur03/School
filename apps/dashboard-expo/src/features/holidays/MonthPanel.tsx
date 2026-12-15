/**
 * The laptop Holidays page's right column, as in the weekly off day mockup: the holidays in the
 * month the calendar shows ("This month") and how many school days that month has once weekly
 * off days and holidays are left out.
 */
import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { plural } from '@/features/admin/errors';
import { WEEKDAY_SHORT, weekdayOf } from '@/features/school/weekly-off';
import { MONTHS } from '@/features/student/format';
import type { Holiday } from '@/lib/api';
import { cn } from '@/lib/utils';
import { dayCount, holidaysInMonth, schoolDaysInMonth } from './model';

export function MonthHolidays({
  holidays,
  year,
  month,
  current,
  onEdit,
}: {
  holidays: readonly Holiday[];
  year: number;
  month: number;
  /** True when the calendar shows today's month, so the heading can say "This month". */
  current: boolean;
  onEdit: (holiday: Holiday) => void;
}) {
  const list = holidaysInMonth(holidays, year, month);
  return (
    <View
      accessibilityLabel={`Holidays in ${MONTHS[month]} ${year}`}
      className="border-border bg-card rounded-[14px] border"
      testID="month-holidays"
    >
      <Text size="sm" weight="semibold" accessibilityRole="header" className="px-[18px] pb-2 pt-4">
        {current ? 'This month' : `${MONTHS[month]} ${year}`}
      </Text>
      {list.length === 0 ? (
        <Text size="sm" color="mutedForeground" className="px-[18px] pb-4">
          No holidays this month.
        </Text>
      ) : (
        list.map((h) => (
          <Pressable
            key={h.id}
            accessibilityRole="button"
            accessibilityLabel={`${h.title}, ${plural(dayCount(h), 'day')}. Edit`}
            onPress={() => onEdit(h)}
            className="hover:bg-accent flex-row items-center gap-3 border-t border-slate-100 px-[18px] py-3 dark:border-slate-800"
          >
            <View className="w-10 items-center">
              <Text size="lg" weight="semibold" tabular>
                {Number(h.start_date.slice(8, 10))}
              </Text>
              <Text size="xs" color="mutedForeground" className="text-[11px] leading-[14px]">
                {WEEKDAY_SHORT[weekdayOf(h.start_date)] ?? ''}
              </Text>
            </View>
            <Text size="sm" weight="medium" numberOfLines={2} className="min-w-0 flex-1">
              {h.title}
            </Text>
            <View
              className={cn(
                'rounded-full px-2 py-0.5',
                h.is_optional ? 'bg-amber-50 dark:bg-amber-950' : 'bg-red-50 dark:bg-red-950',
              )}
            >
              <Text
                size="xs"
                className={
                  h.is_optional
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-red-700 dark:text-red-300'
                }
              >
                {h.is_optional ? 'Optional' : plural(dayCount(h), 'day')}
              </Text>
            </View>
          </Pressable>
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
  return (
    <View
      className="border-border bg-card gap-1.5 rounded-[14px] border px-[18px] py-4"
      testID="school-days"
    >
      <Text size="sm" weight="semibold" accessibilityRole="header">
        School days in {MONTHS[month]}
      </Text>
      <Text size="2xl" weight="semibold" tabular className="text-[28px] leading-[34px]">
        {schoolDaysInMonth(holidays, year, month, offDays)}
      </Text>
      <Text size="xs" color="mutedForeground">
        Weekly off days and holidays left out.
      </Text>
    </View>
  );
}
