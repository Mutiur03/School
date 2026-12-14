/**
 * The month sheet: one class's saved attendance for a month, read only (mockup "Laptop · Month
 * sheet"). Today is taken on the Today tab, so nothing here can be changed.
 *
 * Sticky header and Student column on the web; one column per day up to today (a past month shows
 * every day), the school's weekly off days greyed, a Present share per student at the end, and
 * a legend under the table. Phones open it from ⋯ › Past days with a narrower Student column.
 */
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ChevronLeft, ChevronRight, FileText, Loader2 } from '@/components/ui/icons';
import { StickyTable, frozenEdge, stickyCell, stickyHeader } from '@/components/ui/StickyTable';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import type { AttendanceStatus, AttendanceStudent } from '@/lib/api';
import { cn } from '@/lib/utils';
import { WEEKDAY_NAMES } from '@/features/school/weekly-off';
import { cellKey, MONTHS, presentShare, sheetDays } from './model';

const MARK: Record<AttendanceStatus, { sign: string; word: string; color: string }> = {
  present: { sign: '✓', word: 'Present', color: 'text-emerald-600' },
  absent: { sign: '✕', word: 'Absent', color: 'text-red-600' },
  'run-awayed': { sign: '!', word: 'Ran away', color: 'text-amber-500' },
};
const DAY_W = 36;
const SHARE_W = 76;

export function MonthSheet({
  students,
  saved,
  year,
  month,
  now,
  offDays,
  onStep,
  onExport,
  exporting,
  loading,
  error,
  onRetry,
  phone = false,
}: {
  students: readonly AttendanceStudent[];
  /** Saved marks of this month, keyed `${studentId}-${day}`. */
  saved: Record<string, AttendanceStatus>;
  year: number;
  month: number;
  now: Date;
  /** Weekly off days, 0 = Sunday … 6 = Saturday. */
  offDays: readonly number[];
  onStep: (delta: -1 | 1) => void;
  onExport: () => void;
  exporting: boolean;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  phone?: boolean;
}) {
  const days = sheetDays(year, month, now);
  const isCurrent = year === now.getFullYear() && month === now.getMonth();
  const todayDay = isCurrent ? now.getDate() : null;
  const isOff = (d: number) => offDays.includes(new Date(year, month, d).getDay());
  const nameW = phone ? 150 : 190;
  const monthLabel = `${MONTHS[month] ?? ''} ${year}`;

  const stepper = (
    <View className="flex-row items-center gap-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous month"
        testID="att-month-prev"
        onPress={() => onStep(-1)}
        className="hover:bg-accent active:bg-accent h-10 w-10 items-center justify-center rounded-lg"
      >
        <Icon icon={ChevronLeft} size={20} />
      </Pressable>
      <Text
        weight="semibold"
        tabular
        testID="att-month-label"
        className="min-w-[124px] text-center"
      >
        {monthLabel}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next month"
        accessibilityState={{ disabled: isCurrent }}
        disabled={isCurrent}
        testID="att-month-next"
        onPress={() => onStep(1)}
        className={cn(
          'hover:bg-accent active:bg-accent h-10 w-10 items-center justify-center rounded-lg',
          isCurrent && 'opacity-30',
        )}
      >
        <Icon icon={ChevronRight} size={20} />
      </Pressable>
    </View>
  );

  const head = (
    <View className="flex-row flex-wrap items-center gap-x-3 gap-y-2">
      {stepper}
      <Text size="sm" color="mutedForeground" className="min-w-0 flex-1">
        {phone
          ? 'Saved attendance, read only.'
          : `${monthLabel} · saved attendance, read only. Today is taken on the Today tab.`}
      </Text>
      <Button
        testID="att-export"
        variant="outline"
        icon={exporting ? Loader2 : FileText}
        label={exporting ? 'Exporting…' : 'Export PDF'}
        disabled={exporting || !students.length}
        onPress={onExport}
      />
    </View>
  );

  const offNames = offDays.map((d) => WEEKDAY_NAMES[d]).filter(Boolean);
  const legend = (
    <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
      {(['present', 'absent', 'run-awayed'] as const).map((s) => (
        <View key={s} className="flex-row items-center gap-1.5">
          <Text size="sm" weight="bold" className={MARK[s].color}>
            {MARK[s].sign}
          </Text>
          <Text size="sm" color="mutedForeground">
            {MARK[s].word}
          </Text>
        </View>
      ))}
      {offNames.length ? (
        <Text size="sm" color="mutedForeground">
          Off: {offNames.join(', ')}
        </Text>
      ) : null}
    </View>
  );

  let table;
  if (error && !students.length) {
    table = (
      <ErrorState title="Couldn't load attendance" message={error.message} onRetry={onRetry} />
    );
  } else if (loading) {
    table = (
      <View className="gap-2">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} height={36} />
        ))}
      </View>
    );
  } else if (!students.length) {
    table = <EmptyState message="No students in this class." />;
  } else if (!days.length) {
    table = <EmptyState message="This month hasn't started yet." />;
  } else {
    table = (
      <View className="border-border bg-card overflow-hidden rounded-[14px] border">
        <StickyTable testID="att-month-table" maxHeight="64vh">
          <View className="min-w-full">
            <View className="border-border flex-row border-b bg-slate-100" style={stickyHeader}>
              <View
                className="justify-center bg-slate-100 px-3 py-2.5"
                style={[{ width: nameW }, stickyCell(0, true), frozenEdge]}
              >
                <Text size="xs" weight="semibold" color="mutedForeground">
                  Student
                </Text>
              </View>
              {days.map((d) => {
                const today = d === todayDay;
                const off = isOff(d) && !today;
                return (
                  <View
                    key={d}
                    className={cn('items-center justify-center py-2.5', today && 'bg-slate-200')}
                    style={{ width: today ? 52 : DAY_W }}
                  >
                    <Text
                      size="xs"
                      weight="semibold"
                      tabular
                      className={off ? 'text-slate-400' : 'text-foreground/70'}
                    >
                      {today ? 'Today' : d}
                    </Text>
                  </View>
                );
              })}
              <View className="flex-1 justify-center px-3 py-2.5" style={{ minWidth: SHARE_W }}>
                <Text size="xs" weight="semibold" color="mutedForeground" className="text-right">
                  Present
                </Text>
              </View>
            </View>
            {students.map((s, i) => (
              <View
                key={s.id}
                testID={`att-month-row-${s.id}`}
                className={cn(
                  'flex-row items-stretch',
                  i < students.length - 1 && 'border-border border-b',
                )}
              >
                <View
                  className="bg-card flex-row items-center px-3 py-2"
                  style={[{ width: nameW }, stickyCell(0), frozenEdge]}
                >
                  <Text size="sm" color="mutedForeground" tabular className="w-[26px]">
                    {s.roll}
                  </Text>
                  <Text
                    size="sm"
                    weight="medium"
                    numberOfLines={1}
                    className={cn('min-w-0 flex-1', !s.available && 'opacity-50')}
                  >
                    {s.name}
                  </Text>
                </View>
                {days.map((d) => {
                  const st = saved[cellKey(s.id, d)];
                  const today = d === todayDay;
                  const off = isOff(d) && !today;
                  return (
                    <View
                      key={d}
                      accessibilityLabel={`${d}: ${st ? MARK[st].word : off ? 'Off day' : 'Not marked'}`}
                      className={cn(
                        'items-center justify-center py-2',
                        (today || (off && !st)) && 'bg-slate-50',
                      )}
                      style={{ width: today ? 52 : DAY_W }}
                    >
                      <Text
                        size="sm"
                        weight="bold"
                        className={st ? MARK[st].color : 'text-slate-300'}
                      >
                        {st ? MARK[st].sign : off ? '' : '–'}
                      </Text>
                    </View>
                  );
                })}
                <View className="flex-1 justify-center px-3 py-2" style={{ minWidth: SHARE_W }}>
                  <Text size="sm" weight="medium" tabular className="text-right">
                    {presentShare(saved, s.id, days)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </StickyTable>
      </View>
    );
  }

  return (
    <View testID="att-month" className="gap-3">
      {head}
      {table}
      {students.length && days.length && !loading ? legend : null}
    </View>
  );
}
