/**
 * The Holidays page's month calendar, as in the weekly off day mockup: bordered month stepper,
 * a full-width 7-column grid with holiday days in red, the school's weekly off days in grey
 * (their weekday headings darker), today outlined, a legend, and a date press listing that
 * day's holidays. `large` is the laptop size, with the holiday name or "Off" in each cell.
 */
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { ChevronLeft, ChevronRight, Pencil } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { WEEKDAY_NAMES, WEEKDAY_SHORT } from '@/features/school/weekly-off';
import { formatDate, MONTHS } from '@/features/student/format';
import type { Holiday } from '@/lib/api';
import { cn } from '@/lib/utils';
import { formatRange, holidayDaysInMonth, holidaysOn } from './model';

export function HolidayCalendar({
  holidays,
  year,
  month,
  today,
  offDays,
  large = false,
  onMonth,
  onEdit,
}: {
  holidays: readonly Holiday[];
  year: number;
  /** 0-based month shown; the page owns it so "This month" and School days follow the grid. */
  month: number;
  today: string;
  /** The school's weekly off days (0 = Sunday … 6 = Saturday), drawn grey. */
  offDays: readonly number[];
  /** Laptop size: 52px cells with the holiday name or "Off" under the date. */
  large?: boolean;
  /** Stepping past Dec / Jan passes the new year too, so the page's year selector follows. */
  onMonth: (year: number, month: number) => void;
  /** Edit button on each holiday in the date popup. */
  onEdit?: (holiday: Holiday) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const days = useMemo(() => holidayDaysInMonth(holidays, year, month), [holidays, year, month]);
  const cells = gridCells(year, month);
  const pickedList = picked ? holidaysOn(holidays, picked) : [];
  const pickedOff = picked ? offDays.includes(new Date(`${picked}T00:00:00Z`).getUTCDay()) : false;

  const step = (delta: number) => {
    const m = month + delta;
    if (m < 0) onMonth(year - 1, 11);
    else if (m > 11) onMonth(year + 1, 0);
    else onMonth(year, m);
  };

  return (
    <View
      accessibilityLabel={`${MONTHS[month]} ${year} calendar`}
      className={cn(
        'border-border bg-card rounded-[14px] border',
        large ? 'px-5 pb-[18px] pt-4' : 'px-2.5 pb-3.5 pt-3',
      )}
      testID="holiday-calendar"
    >
      <View className={cn('flex-row items-center justify-between', large ? 'pb-2.5' : 'px-1 pb-2')}>
        <StepButton
          icon={ChevronLeft}
          label="Previous month"
          large={large}
          onPress={() => step(-1)}
        />
        <Text size="base" weight="semibold" testID="month-label">
          {MONTHS[month]} {year}
        </Text>
        <StepButton icon={ChevronRight} label="Next month" large={large} onPress={() => step(1)} />
      </View>
      <View className="flex-row">
        {WEEKDAY_SHORT.map((d, i) => (
          <View key={d} className={cn('h-6 items-center justify-center', gap(large))} style={CELL}>
            <Text
              size="xs"
              weight="medium"
              color={offDays.includes(i) ? 'foreground' : 'mutedForeground'}
            >
              {large ? d : d.slice(0, 2)}
            </Text>
          </View>
        ))}
      </View>
      {weeks(cells).map((week, w) => (
        <View key={`w${w}`} className="flex-row">
          {week.map((cell, d) => {
            const i = w * 7 + d;
            const off = offDays.includes(i % 7);
            if (!cell.date) {
              return (
                <View key={`o${i}`} className={gap(large)} style={CELL}>
                  <View
                    className={cn(
                      large ? 'h-[52px] px-2 py-1.5' : 'h-10 items-center justify-center',
                    )}
                  >
                    <Text size="sm" tabular className="text-slate-300 dark:text-slate-600">
                      {cell.day}
                    </Text>
                  </View>
                </View>
              );
            }
            const name = days.has(cell.date)
              ? holidaysOn(holidays, cell.date)[0]?.title
              : undefined;
            const on = name !== undefined;
            const isToday = cell.date === today;
            return (
              <View key={cell.date} className={gap(large)} style={CELL}>
                <Pressable
                  onPress={() => setPicked(cell.date)}
                  accessibilityRole="button"
                  accessibilityLabel={`${cell.day} ${MONTHS[month]}${on ? `, holiday: ${name}` : off ? ', weekly off' : ''}${isToday ? ', today' : ''}`}
                  testID={`holiday-cal-${cell.day}`}
                  className={cn(
                    'rounded-[10px]',
                    large
                      ? 'h-[52px] justify-between px-2 py-1.5'
                      : 'h-10 items-center justify-center',
                    on
                      ? 'bg-red-600 hover:bg-red-700'
                      : off
                        ? 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600'
                        : 'hover:bg-accent',
                    large && !on && !off && 'border border-slate-100 dark:border-slate-800',
                    isToday && 'border-foreground border-2',
                  )}
                >
                  <Text
                    size="sm"
                    tabular
                    weight={on || isToday ? 'semibold' : 'regular'}
                    className={
                      on ? 'text-white' : off ? 'text-slate-700 dark:text-slate-200' : undefined
                    }
                  >
                    {cell.day}
                  </Text>
                  {large && (on || off) ? (
                    <Text
                      size="xs"
                      weight="medium"
                      numberOfLines={1}
                      className={cn(
                        'text-[10px] leading-3',
                        on ? 'text-white' : 'text-slate-700 dark:text-slate-200',
                      )}
                    >
                      {on ? name : 'Off'}
                    </Text>
                  ) : null}
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
      <View className={cn('flex-row flex-wrap gap-x-3.5 gap-y-1 pt-3', !large && 'px-1')}>
        <Legend swatch="bg-red-600" label="Holiday" />
        <Legend swatch="bg-slate-200 dark:bg-slate-700" label="Weekly off" />
        <Legend swatch="border-foreground border-2" label="Today" />
      </View>

      <Dialog
        open={picked !== null}
        onClose={() => setPicked(null)}
        title={picked ? formatDate(picked) : ''}
        testID="holiday-day"
      >
        {pickedList.length === 0 ? (
          <Text size="sm" color="mutedForeground">
            {pickedOff && picked
              ? `No holiday on this date. ${WEEKDAY_NAMES[new Date(`${picked}T00:00:00Z`).getUTCDay()]} is a weekly off day.`
              : 'No holiday on this date.'}
          </Text>
        ) : (
          <View className="gap-3">
            {pickedList.map((h) => (
              <View key={h.id} className="border-border rounded-lg border p-3">
                <Text size="sm" weight="semibold">
                  {h.title}
                </Text>
                <Text size="xs" color="mutedForeground" tabular>
                  {formatRange(h)}
                  {h.is_optional ? ' · Depends on moon' : ''}
                </Text>
                {h.description ? (
                  <Text size="sm" className="mt-1">
                    {h.description}
                  </Text>
                ) : null}
                {onEdit ? (
                  <Button
                    variant="outline"
                    size="sm"
                    icon={Pencil}
                    label="Edit"
                    className="mt-2 self-start"
                    onPress={() => {
                      setPicked(null);
                      onEdit(h);
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>
        )}
      </Dialog>
    </View>
  );
}

/** Equal day columns. RN flex, not Tailwind flex-1 or a % width: both drop the 7th day on Android. */
const CELL = { flex: 1 } as const;

/** Cells split into rows of 7 (one View per week) so every row holds all seven days. */
function weeks<T>(cells: T[]) {
  const out: T[][] = [];
  for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
  return out;
}

/** The mockup's grid gap: 4px between cells on phones, 6px on laptops. */
const gap = (large: boolean) => (large ? 'p-[3px]' : 'p-0.5');

/** Whole weeks (Sunday first); days outside the month carry no date so they are not pressable. */
function gridCells(year: number, month: number) {
  const first = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  const prevCount = new Date(year, month, 0).getDate();
  const out: { day: number; date: string | null }[] = [];
  for (let i = first - 1; i >= 0; i--) out.push({ day: prevCount - i, date: null });
  for (let d = 1; d <= count; d++) {
    out.push({
      day: d,
      date: `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    });
  }
  for (let d = 1; out.length % 7 !== 0; d++) out.push({ day: d, date: null });
  return out;
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className={cn('h-3 w-3 rounded', swatch)} />
      <Text size="xs" color="mutedForeground">
        {label}
      </Text>
    </View>
  );
}

function StepButton({
  icon,
  label,
  large,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  large: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className={cn(
        'border-border bg-card hover:bg-accent items-center justify-center rounded-[10px] border',
        large ? 'h-9 w-9' : 'h-10 w-10',
      )}
    >
      <Icon icon={icon} size={16} />
    </Pressable>
  );
}
