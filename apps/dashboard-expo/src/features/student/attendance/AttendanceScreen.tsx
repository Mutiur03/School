/**
 * The student's attendance: one month at a time (summary, calendar with holidays and off days, the
 * days missed) and the year month by month. A year is read in one request, so stepping between its
 * months is instant. Laptops put the summary and the year beside the calendar, tablets under it.
 */
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Icon } from '@/components/ui/Icon';
import { CalendarDays, ChevronLeft, ChevronRight } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { Card } from '@/features/overview/parts';
import { todayYmd } from '@/features/holidays/model';
import { useWeeklyOffDays } from '@/features/school/weekly-off';
import { useMinWidth } from '@/hooks/useBreakpoint';
import type { StudentAttendanceDay } from '@/lib/api';
import { cn } from '@/lib/utils';
import { calendarCells, MONTHS, WEEKDAYS } from '../format';
import { useMyYearAttendance, useSchoolHolidays } from '../hooks';
import { Box, EmptyLine, FLEX, GREEN, LoadError, Section } from '../parts';
import {
  cellKind,
  daysText,
  inMonth,
  missedDays,
  sumDays,
  yearMonths,
  type AttendanceSum,
  type CellKind,
  type HolidayLike,
  type MissedDay,
} from './model';
import { AttendanceBar, AttendanceFigures } from './parts';

const CELL: Record<CellKind, { box: string; text: string; label: string; short: string }> = {
  present: {
    box: 'border-emerald-200 bg-emerald-50',
    text: 'text-emerald-800',
    label: 'Present',
    short: 'P',
  },
  absent: { box: 'border-red-200 bg-red-50', text: 'text-red-700', label: 'Absent', short: 'A' },
  ranAway: {
    box: 'border-amber-200 bg-amber-50',
    text: 'text-amber-800',
    label: 'Ran away',
    short: 'R',
  },
  unknown: {
    box: 'border-slate-200 bg-slate-50',
    text: 'text-slate-500',
    label: 'Marked',
    short: '?',
  },
  holiday: {
    box: 'border-blue-200 bg-blue-50',
    text: 'text-blue-800',
    label: 'Holiday',
    short: 'H',
  },
  off: {
    box: 'border-slate-100 bg-slate-100',
    text: 'text-slate-500',
    label: 'Weekly off',
    short: 'Off',
  },
  none: { box: 'border-slate-200 bg-white', text: 'text-slate-700', label: '', short: '' },
};
const LEGEND = ['present', 'absent', 'ranAway', 'holiday'] as const;

function Stepper({
  month,
  year,
  latest,
  onStep,
  wide,
}: {
  month: number;
  year: number;
  latest: boolean;
  onStep: (delta: number) => void;
  wide: boolean;
}) {
  const arrow = (delta: number, off: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={delta < 0 ? 'Previous month' : 'Next month'}
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={() => onStep(delta)}
      testID={delta < 0 ? 'month-prev' : 'month-next'}
      className="h-11 w-11 items-center justify-center rounded-[10px] hover:bg-slate-100 active:bg-slate-100"
    >
      <Icon
        icon={delta < 0 ? ChevronLeft : ChevronRight}
        size={18}
        rawColor={off ? '#cbd5e1' : '#0f172a'}
      />
    </Pressable>
  );
  const body = (
    <>
      {arrow(-1, false)}
      <Text
        weight="semibold"
        accessibilityLiveRegion="polite"
        testID="month-label"
        className={cn('text-center leading-6', wide ? 'w-[168px] text-[17px]' : 'text-[16px]')}
        style={wide ? undefined : FLEX}
      >
        {MONTHS[month]} {year}
      </Text>
      {arrow(1, latest)}
    </>
  );
  if (wide) return <View className="-my-2 -mr-2 flex-row items-center gap-1">{body}</View>;
  return (
    <View className="flex-row items-center gap-1 rounded-[12px] border border-slate-200 bg-white px-0.5 py-px">
      {body}
    </View>
  );
}

function Summary({ s, month, wide }: { s: AttendanceSum; month: number; wide: boolean }) {
  const body = (
    <View className={wide ? 'gap-3.5 px-5 py-4' : 'gap-3 px-4 py-3.5'} testID="attendance-stats">
      <View className="flex-row items-baseline gap-2.5">
        <Text
          weight="semibold"
          tabular
          className={wide ? 'text-[36px] leading-[42px]' : 'text-[32px] leading-[38px]'}
        >
          {s.rate ?? 0}%
        </Text>
        <Text className="min-w-0 text-[14px] leading-5 text-slate-500" style={FLEX}>
          present, {daysText(s)}
        </Text>
      </View>
      <AttendanceBar s={s} />
      <AttendanceFigures s={s} />
    </View>
  );
  if (!wide) return <Card>{body}</Card>;
  return (
    <Box title={MONTHS[month]!} wide>
      {body}
    </Box>
  );
}

function NoneMarked({ wide }: { wide: boolean }) {
  return (
    <Card>
      <View
        className={cn('flex-row items-start gap-3', wide ? 'px-5 py-4' : 'p-3.5')}
        testID="no-attendance"
      >
        <View className="h-9 w-9 items-center justify-center rounded-full bg-slate-100">
          <Icon icon={CalendarDays} size={18} rawColor="#64748b" />
        </View>
        <View className="min-w-0 gap-0.5" style={FLEX}>
          <Text weight="semibold" className="text-[16px] leading-[22px]">
            No days marked yet
          </Text>
          <Text className="text-[14px] leading-5 text-slate-500">
            Your attendance shows here after the teacher takes it.
          </Text>
        </View>
      </View>
    </Card>
  );
}

function Calendar({
  year,
  month,
  records,
  holidays,
  today,
  wide,
  stepper,
}: {
  year: number;
  month: number;
  records: readonly StudentAttendanceDay[];
  holidays: readonly HolidayLike[];
  today: string;
  wide: boolean;
  stepper: React.ReactNode;
}) {
  const { days: offDays } = useWeeklyOffDays();
  const marked = new Map(records.map((r) => [r.date, r.status]));
  const cells = calendarCells(year, month);
  // Full last week, so every cell keeps the width of a seventh.
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => cells[w * 7 + d] ?? null),
  );
  const gap = wide ? 6 : 4;
  const height = wide ? 64 : 46;
  const body = (
    <View testID="attendance-calendar">
      <View style={{ gap, padding: wide ? 16 : 10 }}>
        <View className="flex-row" style={{ gap }}>
          {WEEKDAYS.map((d) => (
            <Text
              key={d}
              weight="semibold"
              className="pb-1 pt-0.5 text-center text-[12px] leading-4 text-slate-500"
              style={FLEX}
            >
              {d}
            </Text>
          ))}
        </View>
        {weeks.map((week, w) => (
          <View key={w} className="flex-row" style={{ gap }}>
            {week.map((c, d) => {
              if (!c) return <View key={d} style={[FLEX, { height }]} />;
              const kind = cellKind(c.date, marked, holidays, offDays);
              const k = CELL[kind];
              const future = kind === 'none' && c.date > today;
              const holiday = kind === 'holiday';
              return (
                <View
                  key={c.date}
                  testID={`cal-${c.day}`}
                  accessible
                  accessibilityLabel={`${c.day} ${MONTHS[month]}${k.label ? `: ${k.label}` : ''}${c.date === today ? ', today' : ''}`}
                  className={cn(
                    'items-center justify-center border',
                    wide ? 'rounded-[10px]' : 'rounded-[8px]',
                    k.box,
                    c.date === today && 'border-2 border-slate-900',
                  )}
                  style={[FLEX, { height }]}
                >
                  <Text
                    weight="semibold"
                    tabular
                    className={cn(
                      wide ? 'text-[15px] leading-5' : 'text-[14px] leading-[17px]',
                      future ? 'text-slate-400' : k.text,
                    )}
                  >
                    {c.day}
                  </Text>
                  {k.short ? (
                    <Text
                      weight="semibold"
                      numberOfLines={1}
                      className={cn(
                        wide ? 'text-[12px] leading-4' : 'text-[11px] leading-[13px]',
                        k.text,
                      )}
                    >
                      {holiday && wide ? 'Holiday' : k.short}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        ))}
      </View>
      <View
        className={cn(
          'flex-row flex-wrap gap-y-2 border-t border-slate-100',
          wide ? 'gap-x-5 px-5 py-3' : 'gap-x-2.5 px-3.5 pb-3 pt-2.5',
        )}
      >
        {LEGEND.map((kind) => (
          <View key={kind} className="flex-row items-center gap-[5px]">
            <View
              className={cn(
                'h-5 w-5 items-center justify-center rounded-[6px] border',
                CELL[kind].box,
              )}
            >
              <Text weight="bold" className={cn('text-[11px] leading-[14px]', CELL[kind].text)}>
                {CELL[kind].short}
              </Text>
            </View>
            <Text className="text-[12px] leading-[18px] text-slate-700">{CELL[kind].label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
  if (!wide) return <Card>{body}</Card>;
  return (
    <Box title="Calendar" right={stepper} wide>
      {body}
    </Box>
  );
}

function Missed({ days, month, wide }: { days: MissedDay[]; month: number; wide: boolean }) {
  return (
    <Section title={`Days missed in ${MONTHS[month]}`} wide={wide} testID="days-missed">
      {days.length ? (
        days.map((d, i) => (
          <View
            key={d.date}
            className={cn(
              'min-h-[50px] flex-row items-center gap-3 py-2',
              wide ? 'px-5' : 'px-4',
              i > 0 && 'border-t border-slate-100',
            )}
          >
            <Text weight="medium" className="text-[15px] leading-5" style={FLEX}>
              {d.label}
            </Text>
            <View
              className={cn(
                'h-6 justify-center rounded-full px-2.5',
                d.ranAway ? 'bg-amber-50' : 'bg-red-50',
              )}
            >
              <Text
                size="xs"
                weight="semibold"
                className={d.ranAway ? 'text-amber-800' : 'text-red-800'}
              >
                {d.ranAway ? 'Ran away' : 'Absent'}
              </Text>
            </View>
          </View>
        ))
      ) : (
        <EmptyLine>No days missed.</EmptyLine>
      )}
    </Section>
  );
}

function Year({
  year,
  records,
  month,
  now,
  wide,
  onPick,
}: {
  year: number;
  records: readonly StudentAttendanceDay[];
  month: number;
  now: Date;
  wide: boolean;
  onPick: (month: number) => void;
}) {
  const s = sumDays(records);
  return (
    <Box
      title={year === now.getFullYear() ? `${year} so far` : String(year)}
      sub={`Present ${s.present} of ${s.total} days, ${s.rate ?? 0}%. Tap a month to see it.`}
      wide={wide}
      testID="attendance-year"
    >
      <View className="py-2">
        {yearMonths({ records: [...records] }, year, now).map((m) => {
          const on = m.month === month;
          return (
            <Pressable
              key={m.month}
              accessibilityRole="button"
              accessibilityLabel={`${MONTHS[m.month]}: ${m.rate === null ? 'nothing marked' : `${m.rate}% present`}`}
              accessibilityState={{ selected: on }}
              testID={`month-${m.month + 1}`}
              onPress={() => onPick(m.month)}
              className={cn(
                'flex-row items-center gap-3 hover:bg-slate-50 active:bg-slate-100',
                wide ? 'h-9 px-5' : 'h-11 px-4',
                on && 'bg-slate-100',
              )}
            >
              <Text
                weight={on ? 'semibold' : 'medium'}
                className="w-8 text-[14px] leading-5 text-slate-700"
              >
                {MONTHS[m.month]!.slice(0, 3)}
              </Text>
              <View className="h-2 overflow-hidden rounded-full bg-slate-200" style={FLEX}>
                <View
                  className="h-2"
                  style={{ width: `${m.rate ?? 0}%`, backgroundColor: GREEN }}
                />
              </View>
              <Text
                weight={on ? 'semibold' : 'regular'}
                tabular
                className="w-11 text-right text-[14px] leading-5 text-slate-700"
              >
                {m.rate === null ? '–' : `${m.rate}%`}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Box>
  );
}

export function AttendanceScreen() {
  const now = new Date();
  // The profile can open the page on an earlier session.
  const { year: yearParam } = useLocalSearchParams<{ year?: string }>();
  const start = Number(yearParam);
  const [at, setAt] = useState(() => ({
    month: now.getMonth(),
    year:
      Number.isInteger(start) && start > 2000 && start <= now.getFullYear()
        ? start
        : now.getFullYear(),
  }));
  const { month, year } = at;
  const wide = useMinWidth('md');
  const split = useWindowDimensions().width >= 1280;
  const q = useMyYearAttendance(year);
  const holidays = useSchoolHolidays();

  const step = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    setAt({ month: d.getMonth(), year: d.getFullYear() });
  };
  const latest = year === now.getFullYear() && month >= now.getMonth();
  const stepper = <Stepper {...at} latest={latest} onStep={step} wide={wide} />;
  const refresh = () => {
    void q.refetch();
    void holidays.refetch();
  };

  let body;
  if (!q.data) {
    body = (
      <>
        {wide ? <View className="flex-row">{stepper}</View> : stepper}
        {q.isError ? (
          <LoadError title="Couldn’t load attendance" onRetry={() => void q.refetch()} />
        ) : (
          <View className="gap-4" testID="attendance-loading" aria-busy>
            <Skeleton height={150} className="rounded-xl" />
            <Skeleton height={360} className="rounded-xl" />
          </View>
        )}
      </>
    );
  } else {
    const all = q.data.records;
    const records = inMonth(all, year, month);
    const s = sumDays(records);
    const summary = s.total ? (
      <Summary s={s} month={month} wide={wide} />
    ) : (
      <NoneMarked wide={wide} />
    );
    const calendar = (
      <Calendar
        {...at}
        records={records}
        holidays={holidays.data ?? []}
        today={todayYmd(now)}
        wide={wide}
        stepper={stepper}
      />
    );
    const missed = s.total ? <Missed days={missedDays(records)} month={month} wide={wide} /> : null;
    const months = all.length ? (
      <Year
        year={year}
        records={all}
        month={month}
        now={now}
        wide={wide}
        onPick={(m) => setAt({ month: m, year })}
      />
    ) : null;
    if (!wide)
      body = (
        <>
          {stepper}
          {summary}
          {calendar}
          {missed}
          {months}
        </>
      );
    else if (split)
      body = (
        <View className="flex-row items-start gap-6">
          <View className="gap-6" style={{ flex: 2 }}>
            {calendar}
            {missed}
          </View>
          <View className="gap-6" style={FLEX}>
            {summary}
            {months}
          </View>
        </View>
      );
    else
      body = (
        <>
          {calendar}
          <View className="flex-row items-start gap-4">
            <View className="gap-4" style={FLEX}>
              {summary}
              {missed}
            </View>
            {months ? <View style={FLEX}>{months}</View> : null}
          </View>
        </>
      );
  }

  return (
    <PageLayout title="Attendance" hideHeader onRefresh={refresh} refreshing={q.isRefetching}>
      <View className={split ? 'gap-6' : 'gap-4'}>{body}</View>
    </PageLayout>
  );
}
