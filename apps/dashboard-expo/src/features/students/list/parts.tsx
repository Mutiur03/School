/**
 * Building blocks of the student list (mockup "Student list"): the photo tile, tags, class
 * headings, the phone row, the tablet card row, chips and the filter count badge.
 */
import type { ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Check } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { fileUrl } from '@/features/student/components';
import type { StudentRow } from '@/lib/api';
import { cn } from '@/lib/utils';
import { classSectionLabel } from '@/features/school-classes/model';
import { rowSub, rowTag, shortPlace, type RowTag } from './model';

const TILE = {
  row: { box: 'h-12 w-10 rounded-[10px]', text: 'text-base' },
  table: { box: 'h-[38px] w-8 rounded-[8px]', text: 'text-sm' },
  big: { box: 'h-[76px] w-16 rounded-[14px]', text: 'text-[26px] leading-8' },
} as const;

/** The student's photo, or the first letter of the name on a grey tile. */
export function Initial({ s, size = 'row' }: { s: StudentRow; size?: keyof typeof TILE }) {
  const url = fileUrl(s.image);
  const t = TILE[size];
  return url ? (
    <Image
      source={{ uri: url }}
      accessibilityElementsHidden
      importantForAccessibility="no"
      resizeMode="cover"
      className={cn('shrink-0 bg-slate-100', t.box)}
    />
  ) : (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn('shrink-0 items-center justify-center bg-slate-100', t.box)}
    >
      <Text weight="semibold" className={cn('text-slate-600', t.text)}>
        {s.name.trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

const TAG_TONE = {
  left: 'bg-slate-100 text-slate-600',
  stipend: 'bg-emerald-50 text-emerald-800',
  group: 'bg-blue-50 text-blue-700',
} as const;

export function Tag({
  label,
  tone,
  big,
}: {
  label: string;
  tone: keyof typeof TAG_TONE;
  /** The details header uses a slightly taller pill. */
  big?: boolean;
}) {
  const [bg, fg] = TAG_TONE[tone].split(' ');
  return (
    <View className={cn('self-start rounded-full', big ? 'px-2 py-px' : 'px-[7px]', bg)}>
      <Text weight="semibold" className={cn('text-xs', big ? 'leading-5' : 'leading-[18px]', fg)}>
        {label}
      </Text>
    </View>
  );
}

export const RowTagPill = ({ tag }: { tag: RowTag | null }) =>
  tag ? <Tag label={tag.label} tone={tag.tone} /> : null;

/** Sticky class heading: "CLASS NINE A" on the left, "52 students" on the right. */
export function GroupHeader({
  label,
  count,
  tone = 'list',
}: {
  label: string;
  count: string;
  /** `table` is the darker heading under the table's column header. */
  tone?: 'list' | 'table';
}) {
  return (
    <View
      accessibilityRole="header"
      className={cn(
        'border-border flex-row justify-between border-b',
        tone === 'list' ? 'bg-slate-50 px-4 pb-1.5 pt-3' : 'bg-slate-100 px-3 pb-1.5 pt-2',
      )}
    >
      <Text
        weight="semibold"
        className={cn(
          'text-xs uppercase tracking-wider',
          tone === 'list' ? 'text-slate-500' : 'text-slate-600',
        )}
      >
        {label}
      </Text>
      <Text
        weight="semibold"
        tabular
        className={cn(
          'text-xs uppercase tracking-wider',
          tone === 'list' ? 'text-slate-500' : 'text-slate-600',
        )}
      >
        {count}
      </Text>
    </View>
  );
}

/** Round-cornered tick box used in select mode and the table. */
export function TickBox({ on, size = 22 }: { on: boolean; size?: 20 | 22 }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn(
        'shrink-0 items-center justify-center border-2',
        size === 22 ? 'h-[22px] w-[22px] rounded-[7px]' : 'h-5 w-5 rounded-[6px]',
        on ? 'border-slate-900 bg-slate-900' : 'border-slate-400 bg-white',
      )}
    >
      {on ? <Icon icon={Check} size={size === 22 ? 14 : 12} rawColor="#ffffff" /> : null}
    </View>
  );
}

const ariaFor = (s: StudentRow) =>
  `${s.name}, roll ${s.roll}, ${classSectionLabel(s.class, s.section)}${
    s.available ? '' : ', left with TC'
  }${s.has_stipend ? ', on stipend' : ''}`;

/**
 * Phone row, 64px: photo tile, name, "Father: … · group", and on the right "Roll 12" with a tag
 * (grouped lists) or the class it sits in (search and other sorts). In select mode a tick box
 * comes first and a tap ticks the row.
 */
export function PhoneStudentRow({
  s,
  grouped,
  selecting,
  selected,
  onPress,
  onLongPress,
  testID,
}: {
  s: StudentRow;
  grouped: boolean;
  selecting: boolean;
  selected: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  testID?: string;
}) {
  const faded = !s.available;
  return (
    <Pressable
      testID={testID}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityLabel={ariaFor(s)}
      accessibilityState={selecting ? { checked: selected } : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      className={cn(
        'min-h-16 flex-row items-center gap-3 border-b border-slate-100 px-4 py-2 active:bg-slate-50',
        selecting && selected ? 'bg-slate-100' : 'bg-card',
      )}
    >
      {selecting ? <TickBox on={selected} /> : null}
      <View className={cn(faded && 'opacity-55')}>
        <Initial s={s} />
      </View>
      <View className={cn('min-w-0 flex-1 gap-px', faded && 'opacity-55')}>
        <Text weight="medium" numberOfLines={1} className="text-[15px] leading-5">
          {s.name}
        </Text>
        <Text numberOfLines={1} className="text-[13px] leading-[17px] text-slate-500">
          {rowSub(s)}
        </Text>
      </View>
      <View className="shrink-0 items-end gap-0.5">
        <Text weight="semibold" tabular className="text-[15px] leading-5">
          Roll {s.roll}
        </Text>
        {grouped ? (
          <RowTagPill tag={rowTag(s)} />
        ) : (
          <Text className="text-xs text-slate-500">{shortPlace(s.class, s.section)}</Text>
        )}
      </View>
    </Pressable>
  );
}

/**
 * Tablet card row: photo, name and father, "Group · 4th subject", father's phone, roll + tag.
 */
export function CardStudentRow({
  s,
  group,
  open,
  selected,
  onPress,
  onLongPress,
  testID,
}: {
  s: StudentRow;
  group: { text: string; tone: 'ok' | 'warn' | 'none' };
  open: boolean;
  selected: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  testID?: string;
}) {
  const faded = !s.available;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={ariaFor(s)}
      onPress={onPress}
      onLongPress={onLongPress}
      className={cn(
        'min-h-16 flex-row items-center gap-3.5 border-b border-slate-100 px-4 py-2 hover:bg-slate-50',
        open ? 'bg-blue-50' : selected ? 'bg-slate-100' : 'bg-card',
      )}
    >
      <View className={cn(faded && 'opacity-55')}>
        <Initial s={s} />
      </View>
      <View className={cn('min-w-0 flex-1', faded && 'opacity-55')}>
        <Text weight="medium" numberOfLines={1} className="text-[15px] leading-5">
          {s.name}
        </Text>
        <Text numberOfLines={1} className="text-[13px] leading-[17px] text-slate-500">
          Father: {s.father_name || '—'}
        </Text>
      </View>
      <Text numberOfLines={1} className={cn('w-40 text-sm', GROUP_TONE[group.tone])}>
        {group.text}
      </Text>
      <Text numberOfLines={1} tabular className="w-[120px] text-sm text-slate-600">
        {s.father_phone || '—'}
      </Text>
      <View className="w-[76px] items-end gap-0.5">
        <Text weight="semibold" tabular className="text-[15px] leading-5">
          Roll {s.roll}
        </Text>
        <RowTagPill tag={rowTag(s)} />
      </View>
    </Pressable>
  );
}

export const GROUP_TONE = {
  ok: 'text-foreground',
  warn: 'text-amber-700',
  none: 'text-slate-400',
} as const;

/**
 * Class chip (12px corners, filled dark when on), section chip (10px corners, 2px dark border
 * when on) or a filter-sheet chip. Wide screens add a count after the label.
 */
export function Chip({
  label,
  on,
  onPress,
  kind = 'class',
  count,
  dashed,
  testID,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  kind?: 'class' | 'section';
  count?: number;
  dashed?: boolean;
  testID?: string;
}) {
  const section = kind === 'section';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={cn(
        'min-h-10 shrink-0 flex-row items-center justify-center gap-1.5 px-3 active:opacity-80',
        section ? 'min-w-12 rounded-[10px]' : 'rounded-[12px]',
        dashed
          ? 'border border-dashed border-slate-400 bg-white'
          : section
            ? on
              ? 'border-2 border-slate-900 bg-slate-100'
              : 'border border-slate-200 bg-white'
            : on
              ? 'border border-slate-900 bg-slate-900'
              : 'border border-slate-300 bg-white',
        !section && !dashed && 'px-3.5',
      )}
    >
      <Text
        className={cn(
          'text-sm',
          section && !on ? 'font-medium' : 'font-semibold',
          !section && on && !dashed ? 'text-white' : 'text-slate-900',
        )}
        numberOfLines={1}
      >
        {label}
      </Text>
      {count !== undefined ? (
        <Text
          tabular
          className={cn('text-xs font-medium', !section && on ? 'text-white/70' : 'text-slate-500')}
        >
          {count.toLocaleString('en-US')}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Small blue count badge for the filter buttons. */
export function CountBadge({ n, floating }: { n: number; floating?: boolean }) {
  if (!n) return null;
  return (
    <View
      className={cn(
        'min-w-[18px] items-center justify-center rounded-full bg-blue-600 px-1',
        floating ? 'absolute -right-[5px] -top-[5px] h-[18px] border-2 border-white' : 'h-5',
      )}
    >
      <Text weight="bold" tabular className="text-[11px] leading-[14px] text-white">
        {n}
      </Text>
    </View>
  );
}

/** Message block for the empty, no-match and error states. */
export function ListMessage({
  tile,
  title,
  text,
  children,
  role,
  testID,
}: {
  tile: ReactNode;
  title: string;
  text: string;
  children?: ReactNode;
  role?: 'alert';
  testID?: string;
}) {
  return (
    <View testID={testID} accessibilityRole={role} className="items-center gap-2.5 px-7 pb-6 pt-14">
      {tile}
      <Text weight="semibold" className="text-center text-lg leading-6">
        {title}
      </Text>
      <Text className="max-w-[420px] text-center text-[15px] leading-[21px] text-slate-600">
        {text}
      </Text>
      {children}
    </View>
  );
}
