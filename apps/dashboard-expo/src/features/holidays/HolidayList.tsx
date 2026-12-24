/**
 * Holidays list from the holidays and events mockup: grouped by month (a grey band with the
 * month's count and school days off), each holiday a row with a date tile, its name, a Now /
 * In N days tag, a Moon date tag for holidays whose date depends on the moon (is_optional),
 * "Tue 17 Mar – Wed 25 Mar · 9 days · 7 school days off" and its note, then a row menu.
 * The card's header has a search box and a "Moon dates only" switch.
 */
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { useControlTouch } from '@/components/ui/control';
import { Moon, Pencil, Trash2 } from '@/components/ui/icons';
import { RowMenu } from '@/components/ui/RowMenu';
import { SearchInput } from '@/components/ui/SearchInput';
import { Text } from '@/components/ui/Text';
import { MONTHS } from '@/features/student/format';
import type { Holiday } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  byMonth,
  daysUntil,
  filterHolidays,
  offLine,
  schoolDaysOff,
  shortDay,
  shortRange,
} from './model';

const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Date tile: red month, big day, weekday (grey when past). */
const COL = { flex: 1 } as const;

export function DateTile({
  ymd,
  muted,
  compact,
}: {
  ymd: string;
  muted?: boolean;
  compact?: boolean;
}) {
  const d = new Date(`${ymd}T00:00:00Z`);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn(
        'border-border bg-card shrink-0 items-center rounded-[10px] border py-1',
        compact ? 'w-11' : 'w-12',
      )}
    >
      <Text
        weight="semibold"
        className={cn(
          'text-[11px] leading-[14px] tracking-wide',
          muted ? 'text-slate-400' : 'text-red-600',
        )}
      >
        {MON[d.getUTCMonth()]}
      </Text>
      <Text
        weight="bold"
        tabular
        className={cn('text-xl leading-6', muted ? 'text-slate-400' : 'text-foreground')}
      >
        {d.getUTCDate()}
      </Text>
      <Text className="text-[11px] leading-[14px] text-slate-500">{WD[d.getUTCDay()]}</Text>
    </View>
  );
}

export function Pill({
  label,
  tone,
  icon,
}: {
  label: string;
  tone: 'green' | 'blue' | 'amber' | 'grey';
  icon?: typeof Moon;
}) {
  const c = {
    green: ['bg-green-100', 'text-green-800', '#166534'],
    blue: ['bg-blue-100', 'text-blue-800', '#1e40af'],
    amber: ['bg-amber-100', 'text-amber-800', '#92400e'],
    grey: ['bg-slate-100', 'text-slate-600', '#475569'],
  }[tone];
  return (
    <View className={cn('h-[22px] flex-row items-center gap-1 rounded-full px-2', c[0])}>
      {icon ? <Icon icon={icon} size={12} rawColor={c[2]} /> : null}
      <Text weight="semibold" numberOfLines={1} className={cn('text-xs leading-[22px]', c[1])}>
        {label}
      </Text>
    </View>
  );
}

export const MoonPill = () => <Pill label="Moon date" tone="amber" icon={Moon} />;

/** Now / In N days, from the holiday's dates. */
export function WhenPill({ start, end, today }: { start: string; end: string; today: string }) {
  if (start <= today && end >= today) return <Pill label="Now" tone="green" />;
  const n = daysUntil(start, today);
  if (n <= 0) return null;
  return <Pill label={n === 1 ? 'Tomorrow' : `In ${n} days`} tone="blue" />;
}

export function HolidayRow({
  h,
  today,
  offDays,
  compact,
  onEdit,
  onDelete,
}: {
  h: Holiday;
  today: string;
  offDays: readonly number[];
  compact?: boolean;
  onEdit: (h: Holiday) => void;
  onDelete: (h: Holiday) => void;
}) {
  const end = h.end_date || h.start_date;
  const past = end < today;
  return (
    <View
      className={cn(
        'hover:bg-accent flex-row items-center border-t border-slate-100 dark:border-slate-800',
        compact ? 'pr-3' : 'pr-4',
      )}
    >
      {/* Beside the menu, not around it: a button can't hold another one. */}
      <Pressable
        testID={`holiday-${h.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${h.title}, ${shortRange(h)}. Edit`}
        onPress={() => onEdit(h)}
        className={cn(
          'min-w-0 flex-1 flex-row items-center gap-3 py-2.5 pr-3',
          compact ? 'pl-3' : 'pl-4',
        )}
      >
        <DateTile ymd={h.start_date} muted={past} compact={compact} />
        <View className="min-w-0 flex-1">
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text
              weight="semibold"
              className={cn('text-[15px] leading-5', past ? 'text-slate-500' : 'text-foreground')}
            >
              {h.title}
            </Text>
            <WhenPill start={h.start_date} end={end} today={today} />
            {h.is_optional ? <MoonPill /> : null}
          </View>
          <Text tabular className="text-[13px] leading-[18px] text-slate-500">
            {dayLine(h, offDays)}
          </Text>
          {h.description && !compact ? (
            <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
              {h.description}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <RowMenu
        title={h.title}
        items={[
          { icon: Pencil, label: 'Edit', onPress: () => onEdit(h) },
          { icon: Trash2, label: 'Delete', destructive: true, onPress: () => onDelete(h) },
        ]}
      />
    </View>
  );
}

const dayLine = (h: Holiday, offDays: readonly number[]) =>
  h.start_date === (h.end_date || h.start_date)
    ? `${shortDay(h.start_date)} · ${offLine(h, offDays)}`
    : `${shortRange(h)} · ${offLine(h, offDays)}`;

/** Month band: "March  2 holidays · 7 school days off" (days counted inside the month). */
function MonthBand({
  year,
  month,
  items,
  offDays,
  compact,
}: {
  year: number;
  month: number;
  items: readonly Holiday[];
  offDays: readonly number[];
  compact?: boolean;
}) {
  const first = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const off = items.reduce(
    (n, h) =>
      n +
      schoolDaysOff(
        {
          start_date: h.start_date < first ? first : h.start_date,
          end_date: h.end_date || h.start_date,
        },
        offDays,
      ),
    0,
  );
  return (
    <View
      className={cn(
        'border-border flex-row flex-wrap items-baseline gap-x-2 border-t bg-slate-50 pb-1.5 pt-3.5 dark:bg-slate-900',
        compact ? 'px-3' : 'px-4',
      )}
    >
      <Text weight="bold" accessibilityRole="header" className="text-sm">
        {MONTHS[month]}
      </Text>
      <Text tabular className="text-xs text-slate-500">
        {items.length} {items.length === 1 ? 'holiday' : 'holidays'} · {off} school{' '}
        {off === 1 ? 'day' : 'days'} off
      </Text>
    </View>
  );
}

export function AllHolidays({
  year,
  holidays,
  today,
  offDays,
  compact,
  loading,
  onEdit,
  onDelete,
}: {
  year: number;
  holidays: readonly Holiday[];
  today: string;
  offDays: readonly number[];
  compact?: boolean;
  loading?: boolean;
  onEdit: (h: Holiday) => void;
  onDelete: (h: Holiday) => void;
}) {
  const [q, setQ] = useState('');
  const [moon, setMoon] = useState(false);
  const touch = useControlTouch();
  const rows = useMemo(
    () =>
      filterHolidays(holidays, q, moon ? ['optional'] : []).sort(
        (a, b) => a.start_date.localeCompare(b.start_date) || a.title.localeCompare(b.title),
      ),
    [holidays, q, moon],
  );
  const groups = byMonth(rows);
  return (
    <View
      testID="holidays"
      className="border-border bg-card overflow-hidden rounded-xl border"
      accessibilityLabel={`All holidays in ${year}`}
    >
      <View
        className={cn(
          'flex-row flex-wrap items-center gap-3',
          compact ? 'px-3 pb-3 pt-3' : 'px-4 py-3.5',
        )}
      >
        <Text
          weight="bold"
          accessibilityRole="header"
          className={cn('text-[17px]', compact ? 'w-full text-[15px]' : 'flex-1')}
        >
          All holidays in {year}
        </Text>
        <View className={cn(compact ? 'min-w-0' : 'w-72')} style={compact ? COL : undefined}>
          <SearchInput
            value={q}
            onChangeText={setQ}
            placeholder="Search holidays"
            label="Search holidays"
            testID="holiday-search"
          />
        </View>
        <Button
          variant={moon ? 'default' : 'outline'}
          icon={Moon}
          className={touch ? 'h-12' : undefined}
          label={compact ? 'Moon dates' : 'Moon dates only'}
          onPress={() => setMoon(!moon)}
          testID="holiday-moon-only"
        />
      </View>
      {loading ? (
        <Text size="sm" color="mutedForeground" className="px-4 pb-4">
          Loading…
        </Text>
      ) : groups.length === 0 ? (
        <Text size="sm" color="mutedForeground" className="border-border border-t px-4 py-4">
          {q || moon ? 'No holidays match.' : `No holidays in ${year} yet.`}
        </Text>
      ) : (
        groups.map((g) => (
          <View key={g.key}>
            <MonthBand
              year={g.year}
              month={g.month}
              items={g.items}
              offDays={offDays}
              compact={compact}
            />
            {g.items.map((h) => (
              <HolidayRow
                key={h.id}
                h={h}
                today={today}
                offDays={offDays}
                compact={compact}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </View>
        ))
      )}
    </View>
  );
}
