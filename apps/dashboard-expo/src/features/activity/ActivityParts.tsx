/** Pieces of the Activity page: the icon tile, a phone row, filter chips and the filter sheet. */
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Icon } from '@/components/ui/Icon';
import {
  Bell,
  BookOpen,
  Briefcase,
  CalendarCheck,
  ClipboardList,
  CreditCard,
  FileText,
  GraduationCap,
  History,
  Image as ImageIcon,
  Landmark,
  Layers,
  Lock,
  MessageSquare,
  PartyPopper,
  Pencil,
  Settings,
  User,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from '@/components/ui/icons';
import { Select, type SelectOption } from '@/components/ui/Select';
import { Text } from '@/components/ui/Text';
import { ListSheet } from '@/features/students/list/ListSheet';
import type { ActivityItem } from '@school/shared-schemas';
import { cn } from '@/lib/utils';
import {
  DATE_CHOICES,
  detailOf,
  isRed,
  timeOf,
  whoOf,
  type DateChoice,
  type FilterState,
} from './model';

const ICONS: Record<string, LucideIcon> = {
  attendance: CalendarCheck,
  marks: Pencil,
  exams: ClipboardList,
  results: ClipboardList,
  students: GraduationCap,
  teachers: Briefcase,
  staff: Users,
  classes: Layers,
  admission: UserPlus,
  registration: UserPlus,
  fees: Wallet,
  accounts: Landmark,
  sms: MessageSquare,
  notices: Bell,
  events: PartyPopper,
  gallery: ImageIcon,
  certificates: FileText,
  documents: BookOpen,
  settings: Settings,
  billing: CreditCard,
  sign_in: User,
};

/** The entry's icon in a soft square; red when something was deleted or a sign-in failed. */
export function EntryTile({ item, size = 36 }: { item: ActivityItem; size?: number }) {
  const red = isRed(item);
  const icon = item.action === 'failed' ? Lock : (ICONS[item.area] ?? History);
  return (
    <View
      style={{ width: size, height: size }}
      className={cn(
        'shrink-0 items-center justify-center rounded-[10px]',
        red ? 'bg-red-50' : 'bg-slate-100',
      )}
    >
      <Icon icon={icon} size={size > 40 ? 20 : 18} rawColor={red ? '#b91c1c' : '#334155'} />
    </View>
  );
}

/** Phone row: what, its line, then who (and the school for the super admin); the time on the right. */
export function EntryRow({
  item,
  first,
  platform,
  onPress,
  me,
  repeats,
  open,
}: {
  item: ActivityItem;
  first: boolean;
  platform: boolean;
  onPress: () => void;
  /** The signed-in super admin, shown as "You". */
  me?: number | string | null;
  /** Stands for several entries: "3 times since 5:09 PM". Pressing shows them. */
  repeats?: string;
  open?: boolean;
}) {
  const who = whoOf(item, me);
  const detail = repeats || detailOf(item);
  return (
    <Pressable
      testID="activity-card"
      accessibilityRole="button"
      accessibilityState={repeats ? { expanded: !!open } : undefined}
      onPress={onPress}
      className={cn(
        'flex-row gap-3 px-3.5 py-3 active:bg-slate-50',
        !first && 'border-t border-slate-100',
      )}
    >
      <EntryTile item={item} />
      <View style={{ flex: 1 }} className="min-w-0">
        <View className="flex-row items-baseline gap-2">
          <Text
            weight="semibold"
            numberOfLines={2}
            style={{ flex: 1 }}
            className="min-w-0 text-[15px] leading-[22px]"
          >
            {item.title}
          </Text>
          <Text tabular className="shrink-0 text-[12px] leading-4 text-slate-500">
            {timeOf(item.at)}
          </Text>
        </View>
        {detail ? (
          <Text numberOfLines={2} className="text-[13px] leading-[19px] text-slate-700">
            {detail}
          </Text>
        ) : null}
        <Text numberOfLines={1} className="text-[13px] leading-[19px] text-slate-500">
          {`${who.name} · ${platform ? schoolName(item) : who.role}`}
        </Text>
      </View>
    </Pressable>
  );
}

/** Super admin list: null means the change was for every school (an exam type). */
export const schoolName = (item: ActivityItem) => item.school?.name ?? 'All schools';

/** Choices as wrapping 44px chips; one is always on. */
function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
  testID,
}: {
  label: string;
  options: readonly SelectOption<T>[];
  value: T;
  onChange: (v: T) => void;
  testID: string;
}) {
  return (
    <SheetField label={label}>
      <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              testID={`${testID}-${o.value}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => onChange(o.value)}
              className={cn(
                'h-11 items-center justify-center rounded-full border px-4',
                on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
              )}
            >
              <Text
                weight="semibold"
                className={cn('text-[14px]', on ? 'text-white' : 'text-slate-900')}
              >
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SheetField>
  );
}

function SheetField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-1.5">
      <Text weight="semibold" className="text-[13px] leading-[18px] text-slate-700">
        {label}
      </Text>
      {children}
    </View>
  );
}

export interface FilterOptions {
  who: SelectOption<string>[];
  area: SelectOption<NonNullable<FilterState['area']>>[];
  action: SelectOption<NonNullable<FilterState['action']>>[];
  /** Super admin only. */
  school?: SelectOption<number>[];
}

/** Phones: every filter in a bottom sheet. They apply as they are picked; the button says how many are left. */
export function FilterSheet({
  open,
  onClose,
  filters,
  options,
  onChange,
  onClear,
  total,
}: {
  open: boolean;
  onClose: () => void;
  filters: FilterState;
  options: FilterOptions;
  onChange: (patch: Partial<FilterState>) => void;
  onClear: () => void;
  /** Undefined while counting. */
  total?: number;
}) {
  return (
    <ListSheet
      open={open}
      onClose={onClose}
      title="Filters"
      testID="activity-filter-sheet"
      headerRight={
        <Pressable
          accessibilityRole="button"
          testID="activity-clear"
          onPress={onClear}
          hitSlop={12}
          className="active:opacity-60"
        >
          <Text weight="semibold" className="text-[14px]">
            Clear all
          </Text>
        </Pressable>
      }
    >
      <View className="gap-4 pb-2">
        {options.school ? (
          <SheetField label="School">
            <Select
              label="School"
              value={filters.school}
              options={options.school}
              onChange={(school) => onChange({ school, who: 'all' })}
            />
          </SheetField>
        ) : null}
        <SheetField label="Who">
          <Select
            label="Who"
            value={filters.who}
            options={options.who}
            onChange={(who) => onChange({ who })}
            testID="activity-who"
          />
        </SheetField>
        <SheetField label="Area">
          <Select
            label="Area"
            value={filters.area}
            options={options.area}
            onChange={(area) => onChange({ area })}
            testID="activity-area"
          />
        </SheetField>
        <Chips
          label="Action"
          testID="activity-action"
          options={options.action}
          value={filters.action ?? 'all'}
          onChange={(action) => onChange({ action })}
        />
        <Chips<DateChoice>
          label="Dates"
          testID="activity-dates"
          options={DATE_CHOICES}
          value={filters.dates}
          onChange={(dates) => onChange({ dates })}
        />
        {filters.dates === 'pick' ? <PickDates filters={filters} onChange={onChange} /> : null}
        <Button
          size="lg"
          label={
            total === undefined
              ? 'Show entries'
              : `Show ${total.toLocaleString('en')} ${total === 1 ? 'entry' : 'entries'}`
          }
          onPress={onClose}
          testID="activity-filter-done"
        />
      </View>
    </ListSheet>
  );
}

export function PickDates({
  filters,
  onChange,
}: {
  filters: FilterState;
  onChange: (patch: Partial<FilterState>) => void;
}) {
  return (
    <View className="flex-row gap-2">
      <View style={{ flex: 1 }} className="min-w-0">
        <DateInput
          prefix="From"
          label="From"
          value={filters.from}
          onChange={(from) => onChange({ from })}
          testID="activity-from"
        />
      </View>
      <View style={{ flex: 1 }} className="min-w-0">
        <DateInput
          prefix="To"
          label="To"
          value={filters.to}
          onChange={(to) => onChange({ to })}
          testID="activity-to"
        />
      </View>
    </View>
  );
}
