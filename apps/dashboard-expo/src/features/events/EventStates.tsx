import type { ReactNode } from 'react';
import { View, type DimensionValue } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { CalendarDays, History, Plus, Search, Star, XIcon } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';

/** A grey shape standing in for text or a picture while events load. */
export function Bone({
  width,
  height,
  strong,
  className,
}: {
  width?: DimensionValue;
  height: DimensionValue;
  /** Darker grey, for titles. */
  strong?: boolean;
  className?: string;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn(
        'rounded-md',
        strong ? 'bg-slate-200 dark:bg-slate-700' : 'bg-slate-100 dark:bg-slate-800',
        className,
      )}
      style={{ width, height }}
    />
  );
}

const ROWS: [DimensionValue, DimensionValue, DimensionValue][] = [
  ['46%', '28%', '72%'],
  ['38%', '34%', '60%'],
  ['52%', '24%', '66%'],
  ['34%', '30%', '56%'],
  ['44%', '26%', '70%'],
];

function SkeletonRow({ i, compact }: { i: number; compact?: boolean }) {
  const [a, b, c] = ROWS[i % ROWS.length] ?? ['50%', '30%', '60%'];
  return (
    <View
      className={cn(
        'flex-row items-center gap-3 py-3',
        compact ? 'px-3' : 'px-4',
        i > 0 && !compact && 'border-t border-slate-100 dark:border-slate-800',
      )}
    >
      <View className="h-[58px] w-12 shrink-0 rounded-[10px] border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800" />
      <View className="min-w-0 gap-2" style={FILL}>
        <Bone width={compact ? '60%' : a} height={14} strong />
        <Bone width={compact ? '36%' : b} height={10} />
        <Bone width={compact ? '80%' : c} height={10} />
      </View>
      {compact ? null : <Bone width={72} height={52} className="rounded-lg" />}
    </View>
  );
}

const FILL = { flex: 1 } as const;

/** Grey rows in place of the event list, so the page keeps its shape while it loads. */
export function EventListSkeleton({ phone }: { phone?: boolean }) {
  if (phone)
    return (
      <View
        testID="events-loading"
        accessibilityRole="progressbar"
        accessibilityLabel="Loading events"
        className="gap-3"
      >
        {[0, 1, 2, 3].map((i) => (
          <View key={i} className="border-border bg-card overflow-hidden rounded-[14px] border">
            <SkeletonRow i={i} compact />
          </View>
        ))}
      </View>
    );
  return (
    <View
      testID="events-loading"
      accessibilityRole="progressbar"
      accessibilityLabel="Loading events"
    >
      {ROWS.map((_, i) => (
        <SkeletonRow key={i} i={i} />
      ))}
    </View>
  );
}

/** Grey shapes in place of the laptop detail card. */
export function EventDetailSkeleton() {
  return (
    <View className="gap-3 p-5">
      <Bone height={200} className="rounded-xl" />
      <Bone width="22%" height={20} strong className="rounded-[10px]" />
      <Bone width="64%" height={22} strong />
      <Bone width="80%" height={12} />
      <Bone width="40%" height={12} />
      <Bone width="95%" height={12} />
      <Bone width="70%" height={12} />
      <View className="mt-1.5 flex-row gap-2">
        <Bone width={130} height={40} className="rounded-xl" />
        <Bone width={90} height={40} className="rounded-xl" />
      </View>
    </View>
  );
}

/** A greyed search box shown while the list loads; typing waits for the events. */
export function SearchSkeleton() {
  return (
    <View className="min-h-10 flex-row items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-900">
      <Icon icon={Search} size={16} rawColor="#cbd5e1" />
      <Text className="text-sm text-slate-300 dark:text-slate-600">
        Search title, place or details
      </Text>
    </View>
  );
}

function Message({
  icon,
  title,
  body,
  children,
  testID,
}: {
  icon: typeof Star;
  title: string;
  body: string;
  children?: ReactNode;
  testID: string;
}) {
  return (
    <View testID={testID} className="items-center gap-2.5 px-6 py-12">
      <View className="h-[52px] w-[52px] items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
        <Icon icon={icon} size={24} rawColor="#64748b" />
      </View>
      <Text weight="bold" accessibilityRole="header" className="text-center text-[19px] leading-6">
        {title}
      </Text>
      <Text tabular className="max-w-[440px] text-center text-sm leading-5 text-slate-500">
        {body}
      </Text>
      {children ? (
        <View className="mt-1.5 flex-row flex-wrap justify-center gap-2">{children}</View>
      ) : null}
    </View>
  );
}

/** The school has no events at all. */
export function NoEvents({ onNew }: { onNew: () => void }) {
  return (
    <Message
      testID="events-empty"
      icon={Star}
      title="No events yet"
      body="Add sports day, prize giving or any school programme with its date, place, a photo and the notice. They show here in date order."
    >
      <Button label="New event" icon={Plus} onPress={onNew} testID="events-empty-new" />
    </Message>
  );
}

/** The Upcoming tab is empty but past events exist. */
export function NoUpcoming({
  last,
  onNew,
  onPast,
}: {
  last: { title: string; day: string } | null;
  onNew: () => void;
  onPast: () => void;
}) {
  return (
    <Message
      testID="events-empty"
      icon={CalendarDays}
      title="Nothing coming up"
      body={
        last
          ? `The last event was ${last.title} on ${last.day}. Add the next one so it shows here.`
          : 'Add the next event so it shows here.'
      }
    >
      <Button label="New event" icon={Plus} onPress={onNew} testID="events-empty-new" />
      <Button variant="outline" label="See past events" icon={History} onPress={onPast} />
    </Message>
  );
}

/** The Past tab is empty but upcoming events exist. */
export function NoPast({ onUpcoming }: { onUpcoming: () => void }) {
  return (
    <Message
      testID="events-empty"
      icon={History}
      title="No past events"
      body="Events move here once their date has passed."
    >
      <Button
        variant="outline"
        label="See upcoming events"
        icon={CalendarDays}
        onPress={onUpcoming}
      />
    </Message>
  );
}

/** A search that matched nothing. */
export function NoMatch({
  query,
  total,
  onClear,
}: {
  query: string;
  total: number;
  onClear: () => void;
}) {
  return (
    <Message
      testID="events-no-match"
      icon={Search}
      title={`No events match “${query}”`}
      body={`Search looks at the title, place and details of all ${total.toLocaleString()} events.`}
    >
      <Button
        variant="outline"
        label="Clear search"
        icon={XIcon}
        onPress={onClear}
        testID="events-clear-search"
      />
    </Message>
  );
}
