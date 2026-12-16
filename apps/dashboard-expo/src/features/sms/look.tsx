/**
 * The SMS mockup's own parts (School app SMS management): rounded cards, on/off switches, pills,
 * the full-width section switch with a failed count, square pick chips, the stats strip and the
 * width hook the screens use to pick phone, tablet or laptop layouts.
 */
import { useState, type ReactNode } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { ChevronDown, ChevronRight, type LucideIcon } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { linkProps } from '@/navigation/linkProps';

export type PillTone = 'red' | 'amber' | 'green' | 'blue' | 'grey' | 'violet';

const PILL: Record<PillTone, string> = {
  red: 'bg-red-100 dark:bg-red-950',
  amber: 'bg-amber-100 dark:bg-amber-950',
  green: 'bg-emerald-100 dark:bg-emerald-950',
  blue: 'bg-blue-100 dark:bg-blue-950',
  grey: 'bg-muted',
  violet: 'bg-violet-100 dark:bg-violet-950',
};
const PILL_TEXT: Record<PillTone, string> = {
  red: 'text-red-700 dark:text-red-300',
  amber: 'text-amber-800 dark:text-amber-300',
  green: 'text-emerald-800 dark:text-emerald-300',
  blue: 'text-blue-700 dark:text-blue-300',
  grey: 'text-slate-700 dark:text-slate-300',
  violet: 'text-violet-700 dark:text-violet-300',
};

/** A small rounded label: "Low", "2 failed · 38 sent", "40 credits". */
export function Pill({ label, tone, testID }: { label: string; tone: PillTone; testID?: string }) {
  return (
    <View className={cn('self-start rounded-full px-2 py-0.5', PILL[tone])} testID={testID}>
      <Text size="xs" weight="semibold" className={PILL_TEXT[tone]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** The mockup's card: 16px corners on phones, 14px on wide screens, white with a hairline. */
export function Card({
  children,
  tone = 'plain',
  className,
  testID,
}: {
  children: ReactNode;
  tone?: 'plain' | 'red' | 'amber';
  className?: string;
  testID?: string;
}) {
  return (
    <View
      className={cn(
        'rounded-2xl border',
        tone === 'red'
          ? 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40'
          : tone === 'amber'
            ? 'bg-card border-amber-200 dark:border-amber-900'
            : 'border-border bg-card',
        className,
      )}
      testID={testID}
    >
      {children}
    </View>
  );
}

/** Card heading row: title on the left, anything on the right. */
export function CardHead({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View className="flex-row items-center justify-between gap-3 px-4 pb-1.5 pt-3.5">
      <Text size="base" weight="semibold">
        {title}
      </Text>
      {right}
    </View>
  );
}

/** The mockup's on/off switch: 52 by 32, dark when on, grey when off. */
export function Switch({
  on,
  onChange,
  label,
  disabled,
  testID,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      role="switch"
      aria-checked={on}
      aria-label={label}
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      onPress={() => onChange(!on)}
      hitSlop={6}
      className={cn(
        'h-8 w-[52px] shrink-0 flex-row rounded-full p-[3px]',
        on ? 'bg-primary justify-end' : 'justify-start bg-slate-300 dark:bg-slate-600',
        disabled && 'opacity-50',
      )}
      testID={testID}
    >
      <View className="h-[26px] w-[26px] rounded-full bg-white shadow-sm" />
    </Pressable>
  );
}

/** Grey track with a white pill on the chosen option (ranges, status, language). */
export function SegPick<T extends string>({
  options,
  value,
  onChange,
  label,
  fill,
  testID,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  /** Stretch the options across the row. */
  fill?: boolean;
  testID?: string;
}) {
  return (
    <View
      className={cn('bg-muted flex-row rounded-xl p-[3px]', !fill && 'self-start')}
      role="radiogroup"
      aria-label={label}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            role="radio"
            aria-checked={on}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            className={cn(
              'min-h-9 items-center justify-center rounded-[9px] px-3',
              fill && 'flex-1',
              on && 'bg-background shadow-sm',
            )}
            testID={testID ? `${testID}-${o.value}` : undefined}
          >
            <Text
              size="sm"
              weight={on ? 'semibold' : 'medium'}
              color={on ? undefined : 'mutedForeground'}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Section switch: full width with filled pills on phones, underlined tabs on wide screens. */
export function SectionTabs<T extends string>({
  tabs,
  value,
  onChange,
  wide,
  right,
  testID,
}: {
  tabs: readonly { id: T; label: string; badge?: number }[];
  value: T;
  onChange: (v: T) => void;
  wide: boolean;
  right?: ReactNode;
  testID?: string;
}) {
  const badge = (n?: number) =>
    n ? (
      <View className="h-5 min-w-5 items-center justify-center rounded-full bg-red-100 px-1.5 dark:bg-red-950">
        <Text size="xs" weight="semibold" className="text-red-700 dark:text-red-300" tabular>
          {n > 99 ? '99+' : String(n)}
        </Text>
      </View>
    ) : null;
  if (!wide) {
    return (
      <View
        className="border-border bg-card -mx-4 flex-row gap-1 border-b px-3 py-2 sm:-mx-6"
        role="tablist"
        aria-label="SMS sections"
      >
        {tabs.map((t) => {
          const on = t.id === value;
          return (
            <Pressable
              key={t.id}
              role="tab"
              aria-selected={on}
              accessibilityState={{ selected: on }}
              onPress={() => onChange(t.id)}
              className={cn(
                'min-h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded-[10px]',
                on && 'bg-primary',
              )}
              testID={testID ? `${testID}-${t.id}` : undefined}
            >
              <Text
                size="sm"
                weight={on ? 'semibold' : 'medium'}
                color={on ? 'primaryForeground' : 'mutedForeground'}
              >
                {t.label}
              </Text>
              {badge(t.badge)}
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <View className="border-border flex-row flex-wrap items-center justify-between gap-3 border-b">
      <View className="flex-row gap-1" role="tablist" aria-label="SMS sections">
        {tabs.map((t) => {
          const on = t.id === value;
          return (
            <Pressable
              key={t.id}
              role="tab"
              aria-selected={on}
              accessibilityState={{ selected: on }}
              onPress={() => onChange(t.id)}
              className={cn(
                'flex-row items-center gap-1.5 border-b-2 px-4 py-2.5',
                on ? 'border-primary' : 'border-transparent',
              )}
              testID={testID ? `${testID}-${t.id}` : undefined}
            >
              <Text
                size="sm"
                weight={on ? 'semibold' : 'medium'}
                color={on ? undefined : 'mutedForeground'}
              >
                {t.label}
              </Text>
              {badge(t.badge)}
            </Pressable>
          );
        })}
      </View>
      {right ? <View className="flex-row gap-2 pb-2">{right}</View> : null}
    </View>
  );
}

/** A tappable choice: square (classes) or round (filters), dark when picked. */
export function PickChip({
  label,
  on,
  onPress,
  round,
  dropdown,
  testID,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  round?: boolean;
  /** Shows a down arrow: the chip opens the filter sheet. */
  dropdown?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      role="button"
      aria-pressed={on}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={cn(
        'flex-row items-center justify-center gap-1 border px-3',
        round ? 'min-h-9 rounded-full' : 'min-h-10 min-w-16 rounded-[10px]',
        on ? 'bg-primary border-primary' : 'bg-card border-slate-300 dark:border-slate-600',
      )}
      testID={testID}
    >
      <Text size="sm" weight="semibold" color={on ? 'primaryForeground' : undefined}>
        {label}
      </Text>
      {dropdown ? (
        <Icon icon={ChevronDown} size={14} color={on ? 'primaryForeground' : 'foreground'} />
      ) : null}
    </Pressable>
  );
}

/** Row button with a tinted icon square, two lines and an arrow (failed today, first steps). */
export function RowButton({
  icon,
  lead,
  title,
  sub,
  tone = 'plain',
  onPress,
  href,
  testID,
}: {
  icon?: LucideIcon;
  /** Shown in the square instead of an icon, e.g. a step number. */
  lead?: string;
  title: string;
  sub: string;
  tone?: 'plain' | 'red';
  onPress: () => void;
  href?: string;
  testID?: string;
}) {
  return (
    <Pressable
      {...(href ? linkProps(href, onPress) : { onPress })}
      accessibilityRole="button"
      className={cn(
        'flex-row items-center gap-3 rounded-[14px] border p-3.5',
        tone === 'red'
          ? 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40'
          : 'border-border bg-card',
      )}
      testID={testID}
    >
      <View
        className={cn(
          'h-9 w-9 items-center justify-center rounded-[10px]',
          tone === 'red' ? 'bg-red-100 dark:bg-red-950' : 'bg-muted',
        )}
      >
        {icon ? (
          <Icon icon={icon} size={18} color={tone === 'red' ? 'destructive' : 'foreground'} />
        ) : (
          <Text size="sm" weight="bold">
            {lead}
          </Text>
        )}
      </View>
      <View className="min-w-0 flex-1">
        <Text size="base" weight="semibold">
          {title}
        </Text>
        <Text size="sm" color="mutedForeground">
          {sub}
        </Text>
      </View>
      <Icon icon={ChevronRight} size={18} color="mutedForeground" />
    </Pressable>
  );
}

/** One row of four numbers split by hairlines (a send's Sent / Failed / Sending / Credits). */
export function StatsRow({
  stats,
}: {
  stats: readonly { label: string; value: string; tone?: 'red' | 'green' }[];
}) {
  return (
    <View className="border-border bg-card flex-row rounded-2xl border">
      {stats.map((s, i) => (
        <View
          key={s.label}
          className={cn('flex-1 items-center px-1.5 py-2.5', i > 0 && 'border-border border-l')}
        >
          <Text
            size="xl"
            weight="bold"
            tabular
            className={
              s.tone === 'red'
                ? 'text-red-700 dark:text-red-400'
                : s.tone === 'green'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : undefined
            }
          >
            {s.value}
          </Text>
          <Text size="xs" color="mutedForeground">
            {s.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A number tile: label, big value, small line. */
export function Tile({
  label,
  value,
  sub,
  red,
  testID,
}: {
  label: string;
  value: string;
  sub?: string;
  red?: boolean;
  testID?: string;
}) {
  return (
    <View
      className="border-border bg-card min-w-0 flex-1 gap-0.5 rounded-[14px] border p-3.5"
      testID={testID}
    >
      <Text size="xs" weight="semibold" color="mutedForeground">
        {label}
      </Text>
      <Text
        size="xl"
        weight="bold"
        tabular
        className={red ? 'text-red-700 dark:text-red-400' : undefined}
      >
        {value}
      </Text>
      {sub ? (
        <Text size="xs" color="mutedForeground" numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The content width, measured: the mockup picks its layout from the space beside the navigation
 * (laptop two columns from 900, the Sent list with its detail beside it from 980), not from the
 * window, so a tablet with the side bar open keeps one column.
 */
export function useContentWidth() {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    setWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
  };
  return { width, onLayout };
}
