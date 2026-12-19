/**
 * Events parts from the holidays and events mockup (Dec 18):
 * - EventTabs: Upcoming / Past / All with counts.
 * - EventRow: date tile, title, Today / Tomorrow / In N days tag, "Weekly off day" tag, the place
 *   and a PDF mark, the details line, a photo thumb and a row menu. Laptop marks the picked row.
 * - PhoneEventCard: the row in its own card, under a 120px photo banner when the event has one.
 * - EventDetail: photo, tag, title, the date with whether school is open, place, details, the
 *   notice PDF row, Edit event / Delete. Beside the list on laptop, as its own view elsewhere.
 */
import { Image, Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  CalendarDays,
  ExternalLink,
  FileText,
  MapPin,
  PartyPopper,
  Pencil,
  Trash2,
} from '@/components/ui/icons';
import { RowMenu } from '@/components/ui/RowMenu';
import { Text } from '@/components/ui/Text';
import { openStoredFile } from '@/features/admin/open-file';
import { DateTile, Pill } from '@/features/holidays/HolidayList';
import { dayName, isOffDay, shortDay } from '@/features/holidays/model';
import { fileUrl } from '@/features/student/components';
import type { SchoolEvent } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Bone } from './EventStates';
import { whenLabel, type EventTab } from './model';

/** "Thu 24 Dec", with the year when it isn't this year's. */
export function eventDay(date: string, today: string) {
  return date.slice(0, 4) === today.slice(0, 4)
    ? shortDay(date)
    : `${shortDay(date)} ${date.slice(0, 4)}`;
}

export function WhenTag({ date, today }: { date: string; today: string }) {
  const l = whenLabel(date, today);
  if (!l) return null;
  return <Pill label={l} tone={l === 'Today' ? 'green' : 'blue'} />;
}

export function EventTabs({
  tab,
  counts,
  onChange,
  compact,
  loading,
}: {
  tab: EventTab;
  counts: Record<EventTab, number>;
  onChange: (t: EventTab) => void;
  compact?: boolean;
  /** Counts not known yet: grey bars in their place. */
  loading?: boolean;
}) {
  const tabs: { value: EventTab; label: string }[] = [
    { value: 'upcoming', label: 'Upcoming' },
    { value: 'past', label: 'Past' },
    { value: 'all', label: 'All' },
  ];
  return (
    <View
      accessibilityRole="tablist"
      className={cn('border-border flex-row gap-5 border-b', compact ? 'px-3' : 'px-4')}
    >
      {tabs.map((t) => {
        const on = t.value === tab;
        return (
          <Pressable
            key={t.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            testID={`events-tab-${t.value}`}
            onPress={() => onChange(t.value)}
            className={cn(
              'min-h-11 flex-row items-center gap-1.5 border-b-2 px-1',
              on ? 'border-foreground' : 'border-transparent',
            )}
          >
            <Text
              weight="semibold"
              className={cn('text-sm', on ? 'text-foreground' : 'text-slate-500')}
            >
              {t.label}
            </Text>
            {loading ? (
              <Bone width={16} height={10} strong className="rounded-[5px]" />
            ) : (
              <Text tabular className="text-sm text-slate-500">
                {counts[t.value].toLocaleString()}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

function Thumb({ e }: { e: SchoolEvent }) {
  const url = fileUrl(e.image);
  return url ? (
    <Image
      source={{ uri: url }}
      accessibilityLabel=""
      resizeMode="cover"
      className="h-[52px] w-[72px] shrink-0 rounded-lg bg-slate-100"
    />
  ) : (
    <View className="h-[52px] w-[72px] shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800">
      <Icon icon={PartyPopper} size={18} rawColor="#94a3b8" />
    </View>
  );
}

export function eventMenu(
  e: SchoolEvent,
  onEdit: (e: SchoolEvent) => void,
  onDelete: (e: SchoolEvent) => void,
) {
  return [
    { icon: Pencil, label: 'Edit', onPress: () => onEdit(e) },
    ...(e.file
      ? [{ icon: FileText, label: 'Open notice PDF', onPress: () => void openStoredFile(e.file) }]
      : []),
    { icon: Trash2, label: 'Delete', destructive: true, onPress: () => onDelete(e) },
  ];
}

export function EventRow({
  e,
  today,
  offDays,
  selected,
  compact,
  first,
  onPress,
  onEdit,
  onDelete,
}: {
  e: SchoolEvent;
  today: string;
  offDays: readonly number[];
  selected?: boolean;
  compact?: boolean;
  /** No top line (first row in a card). */
  first?: boolean;
  onPress: (e: SchoolEvent) => void;
  onEdit: (e: SchoolEvent) => void;
  onDelete: (e: SchoolEvent) => void;
}) {
  const past = e.date < today;
  return (
    <Pressable
      testID={`event-${e.id}`}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={`${e.title}, ${eventDay(e.date, today)}`}
      onPress={() => onPress(e)}
      className={cn(
        'flex-row items-center gap-3 py-2.5',
        compact ? 'px-3' : 'px-4',
        !first && 'border-t border-slate-100 dark:border-slate-800',
        selected ? 'bg-blue-50 dark:bg-blue-950' : 'hover:bg-slate-50 dark:hover:bg-slate-900',
      )}
      style={selected ? { boxShadow: 'inset 3px 0 0 #2563eb' } : undefined}
    >
      <DateTile ymd={e.date} muted={past} compact={compact} />
      <View className="min-w-0 flex-1">
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          <Text
            weight="semibold"
            className={cn('text-[15px] leading-5', past ? 'text-slate-500' : 'text-foreground')}
          >
            {e.title}
          </Text>
          <WhenTag date={e.date} today={today} />
          {isOffDay(e.date, offDays) ? <Pill label="Weekly off day" tone="grey" /> : null}
        </View>
        {e.location || e.file ? (
          <View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-0.5">
            {e.location ? (
              <View className="min-w-0 flex-row items-center gap-1">
                <Icon icon={MapPin} size={13} rawColor="#64748b" />
                <Text
                  numberOfLines={1}
                  className="shrink text-[13px] leading-[18px] text-slate-500"
                >
                  {e.location}
                </Text>
              </View>
            ) : null}
            {e.file ? (
              <View className="flex-row items-center gap-1">
                <Icon icon={FileText} size={13} rawColor="#1d4ed8" />
                <Text className="text-[13px] leading-[18px] text-blue-700">PDF</Text>
              </View>
            ) : null}
          </View>
        ) : null}
        {!compact && e.details ? (
          <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
            {e.details}
          </Text>
        ) : null}
      </View>
      {compact ? null : <Thumb e={e} />}
      <RowMenu title={e.title} items={eventMenu(e, onEdit, onDelete)} />
    </Pressable>
  );
}

/** Phone: each event in its own card, under its photo when it has one. */
export function PhoneEventCard(props: Parameters<typeof EventRow>[0]) {
  const url = fileUrl(props.e.image);
  return (
    <View className="border-border bg-card overflow-hidden rounded-[14px] border">
      {url ? (
        <Image
          source={{ uri: url }}
          accessibilityLabel=""
          resizeMode="cover"
          className="h-[120px] w-full bg-slate-100"
        />
      ) : null}
      <EventRow {...props} compact first />
    </View>
  );
}

/** "Thursday, school is open" / "Friday, a weekly off day". */
export function dayNote(date: string, offDays: readonly number[]) {
  return isOffDay(date, offDays)
    ? `a ${dayName(date)}, a weekly off day`
    : `a ${dayName(date)}, school is open`;
}

export function EventDetail({
  e,
  today,
  offDays,
  phone,
  onEdit,
  onDelete,
}: {
  e: SchoolEvent;
  today: string;
  offDays: readonly number[];
  phone?: boolean;
  onEdit: (e: SchoolEvent) => void;
  onDelete: (e: SchoolEvent) => void;
}) {
  const url = fileUrl(e.image);
  return (
    <View testID="event-detail" className={cn('gap-3.5', phone ? 'p-4' : 'p-5')}>
      {url ? (
        <Image
          source={{ uri: url }}
          accessibilityLabel={e.title}
          resizeMode="cover"
          className="h-[200px] w-full rounded-[12px] bg-slate-100"
        />
      ) : (
        <View className="h-[200px] items-center justify-center rounded-[12px] bg-slate-100 dark:bg-slate-800">
          <Icon icon={PartyPopper} size={36} rawColor="#94a3b8" />
        </View>
      )}
      <View className="gap-1.5">
        <View className="flex-row">
          <WhenTag date={e.date} today={today} />
        </View>
        <Text weight="bold" accessibilityRole="header" className="text-[22px] leading-7">
          {e.title}
        </Text>
      </View>
      <View className="gap-1.5">
        <View className="flex-row items-center gap-2">
          <Icon icon={CalendarDays} size={16} rawColor="#64748b" />
          <Text tabular className="shrink text-sm text-slate-700 dark:text-slate-300">
            {`${shortDay(e.date)} ${e.date.slice(0, 4)} · ${dayNote(e.date, offDays)}`}
          </Text>
        </View>
        {e.location ? (
          <View className="flex-row items-center gap-2">
            <Icon icon={MapPin} size={16} rawColor="#64748b" />
            <Text className="shrink text-sm text-slate-700 dark:text-slate-300">{e.location}</Text>
          </View>
        ) : null}
      </View>
      {e.details ? (
        <Text className="text-sm leading-[21px] text-slate-700 dark:text-slate-300">
          {e.details}
        </Text>
      ) : null}
      {e.file ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open the notice PDF of ${e.title}`}
          onPress={() => void openStoredFile(e.file)}
          className="border-border flex-row items-center gap-2.5 rounded-[10px] border px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-900"
        >
          <View className="h-8 w-8 items-center justify-center rounded-lg bg-red-100">
            <Icon icon={FileText} size={16} rawColor="#b91c1c" />
          </View>
          <Text weight="semibold" className="flex-1 text-sm">
            Notice PDF
          </Text>
          <Icon icon={ExternalLink} size={16} rawColor="#64748b" />
        </Pressable>
      ) : null}
      <View className="flex-row gap-2">
        <View style={phone ? { flex: 1 } : undefined}>
          <Button icon={Pencil} label="Edit event" onPress={() => onEdit(e)} testID="event-edit" />
        </View>
        <Button
          variant="outline"
          icon={Trash2}
          label="Delete"
          onPress={() => onDelete(e)}
          testID="event-delete"
        />
      </View>
    </View>
  );
}
