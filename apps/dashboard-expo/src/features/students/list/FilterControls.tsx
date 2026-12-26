/**
 * Filter and sort controls: the body of the phone's "Filter and sort" sheet and the tablet's
 * dialog (Show, Only students on stipend, Group, 4th subject, Sort), and the laptop's inline row
 * (Show segments, On stipend, and Group / 4th subject / Sort menus).
 */
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { ChevronDown } from '@/components/ui/icons';
import { RadioRows } from '@/components/ui/RadioRows';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import {
  SORT_OPTIONS,
  STATUS_OPTIONS,
  sortLabel,
  type ListFilters,
  type SortChoice,
  type StatusFilter,
} from './model';
import { Chip } from './parts';
import { PopOption, PopoverCard, usePopover } from '@/components/ui/Popover';

export interface FilterChoices {
  /** Group and 4th subject only show when the list can hold Nine to Twelve. */
  seniors: boolean;
  /** "Classes Nine and Ten": which classes have groups this session. */
  seniorHint: string;
  groups: readonly string[];
  fourth: readonly { value: string; label: string }[];
  /** Students on stipend this session, for the switch's hint. */
  stipendCount: number | null;
}

const statusSegs = STATUS_OPTIONS.map((o) => ({ ...o, testID: `filter-status-${o.value}` }));

function ChipGroup({
  title,
  hint,
  options,
  value,
  onChange,
  testID,
}: {
  title: string;
  hint?: string;
  options: readonly { value: string | null; label: string }[];
  value: string | null;
  onChange: (v: string | null) => void;
  testID: string;
}) {
  return (
    <View className="gap-2" testID={testID}>
      <View className="flex-row items-baseline justify-between gap-2">
        <Text weight="semibold" className="text-sm">
          {title}
        </Text>
        {hint ? <Text className="text-xs text-slate-500">{hint}</Text> : null}
      </View>
      <View className="flex-row flex-wrap gap-1.5">
        {options.map((o) => (
          <Chip
            key={o.value ?? 'any'}
            label={o.label}
            on={value === o.value}
            onPress={() => onChange(o.value)}
          />
        ))}
      </View>
    </View>
  );
}

/** Sheet / dialog body. `sortAsChips` is the tablet dialog (Sort as chips, like its menus). */
export function FilterBody({
  filters: f,
  onChange,
  choices: c,
  sortAsChips,
}: {
  filters: ListFilters;
  onChange: (next: ListFilters) => void;
  choices: FilterChoices;
  sortAsChips?: boolean;
}) {
  const set = (patch: Partial<ListFilters>) => onChange({ ...f, ...patch });
  return (
    <View className="gap-[18px]">
      <View className="gap-2">
        {sortAsChips ? null : (
          <Text weight="semibold" className="text-sm">
            Show
          </Text>
        )}
        <SegmentedControl<StatusFilter>
          fill
          accessibilityLabel="Show"
          segments={statusSegs}
          value={f.status}
          onChange={(status) => set({ status })}
          className="bg-slate-100"
        />
      </View>
      <Switch
        testID="filter-stipend"
        value={f.stipendOnly}
        onChange={(stipendOnly) => set({ stipendOnly })}
        label="Only students on stipend"
        description={
          sortAsChips || c.stipendCount == null
            ? undefined
            : `${c.stipendCount.toLocaleString('en-US')} students this session`
        }
      />
      {c.seniors ? (
        <ChipGroup
          testID="filter-group"
          title="Group"
          hint={c.seniorHint}
          value={f.group}
          onChange={(group) => set({ group })}
          options={[
            { value: null, label: 'Any' },
            ...c.groups.map((g) => ({ value: g, label: g })),
          ]}
        />
      ) : null}
      {c.seniors && c.fourth.length ? (
        <ChipGroup
          testID="filter-fourth"
          title="4th subject"
          hint={sortAsChips ? undefined : 'Subjects in use this session'}
          value={f.fourth}
          onChange={(fourth) => set({ fourth })}
          options={[{ value: null, label: 'Any' }, ...fourthChips(c.fourth)]}
        />
      ) : null}
      {sortAsChips ? (
        <ChipGroup
          testID="filter-sort"
          title="Sort"
          value={f.sort}
          onChange={(sort) => set({ sort: (sort ?? 'class') as SortChoice })}
          options={SORT_OPTIONS}
        />
      ) : (
        <View className="gap-1">
          <Text weight="semibold" className="text-sm">
            Sort by
          </Text>
          <RadioRows<SortChoice>
            accessibilityLabel="Sort by"
            options={SORT_OPTIONS.map((o) => ({ ...o, testID: `filter-sort-${o.value}` }))}
            value={f.sort}
            onChange={(sort) => set({ sort })}
          />
        </View>
      )}
    </View>
  );
}

/** "Not set" goes last, after the subjects in use. */
const fourthChips = (opts: readonly { value: string; label: string }[]) => [
  ...opts.filter((o) => o.value !== 'none'),
  ...opts.filter((o) => o.value === 'none').map((o) => ({ ...o, label: 'Not set' })),
];

/** Laptop (1280px and up): the filters inline in the tools row. */
export function InlineFilters({
  filters: f,
  onChange,
  choices: c,
}: {
  filters: ListFilters;
  onChange: (next: ListFilters) => void;
  choices: FilterChoices;
}) {
  const set = (patch: Partial<ListFilters>) => onChange({ ...f, ...patch });
  const groupLabel = f.group ?? 'Any';
  const fourthOpts = fourthChips(c.fourth);
  const fourthLabel = f.fourth
    ? (fourthOpts.find((o) => o.value === f.fourth)?.label ?? 'Any')
    : 'Any';
  return (
    <>
      <SegmentedControl<StatusFilter>
        accessibilityLabel="Show"
        segments={statusSegs}
        value={f.status}
        onChange={(status) => set({ status })}
        className="bg-slate-200"
      />
      <Pressable
        testID="filter-stipend"
        accessibilityRole="button"
        accessibilityState={{ selected: f.stipendOnly }}
        onPress={() => set({ stipendOnly: !f.stipendOnly })}
        className={cn(
          'min-h-11 flex-row items-center rounded-[12px] border px-3.5',
          f.stipendOnly
            ? 'border-emerald-700 bg-emerald-50'
            : 'border-slate-300 bg-white hover:bg-slate-50',
        )}
      >
        <Text weight="semibold" className={cn('text-sm', f.stipendOnly && 'text-emerald-800')}>
          On stipend
        </Text>
      </Pressable>
      {c.seniors ? (
        <MenuButton
          label="Group"
          value={groupLabel}
          on={!!f.group}
          note={c.seniorHint}
          options={[
            { value: null, label: 'Any' },
            ...c.groups.map((g) => ({ value: g, label: g })),
          ]}
          selected={f.group}
          onPick={(group) => set({ group })}
          testID="filter-group"
        />
      ) : null}
      {c.seniors && fourthOpts.length ? (
        <MenuButton
          label="4th subject"
          value={fourthLabel}
          on={!!f.fourth}
          note="Subjects in use this session"
          options={[{ value: null, label: 'Any' }, ...fourthOpts]}
          selected={f.fourth}
          onPick={(fourth) => set({ fourth })}
          testID="filter-fourth"
        />
      ) : null}
      <MenuButton
        label="Sort"
        value={sortLabel(f.sort)}
        on={f.sort !== 'class'}
        options={SORT_OPTIONS}
        selected={f.sort}
        onPick={(sort) => set({ sort: (sort ?? 'class') as SortChoice })}
        testID="filter-sort"
      />
    </>
  );
}

function MenuButton({
  label,
  value,
  on,
  note,
  options,
  selected,
  onPick,
  testID,
}: {
  label: string;
  value: string;
  on: boolean;
  note?: string;
  options: readonly { value: string | null; label: string }[];
  selected: string | null;
  onPick: (v: string | null) => void;
  testID: string;
}) {
  const pop = usePopover();
  return (
    <>
      <Pressable
        ref={pop.ref}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        accessibilityState={{ expanded: pop.isOpen }}
        onPress={pop.toggle}
        className={cn(
          'min-h-11 flex-row items-center gap-1.5 rounded-[12px] border bg-white pl-3.5 pr-2.5 hover:bg-slate-50',
          on ? 'border-slate-900' : 'border-slate-300',
        )}
      >
        <Text className="text-sm text-slate-500">{label}</Text>
        <Text weight="semibold" className="text-sm">
          {value}
        </Text>
        <Icon icon={ChevronDown} size={16} rawColor="#64748b" />
      </Pressable>
      <PopoverCard pop={pop} width={240} label={label} testID={`${testID}-menu`}>
        {note ? <Text className="px-2.5 pb-1 pt-1.5 text-xs text-slate-500">{note}</Text> : null}
        {options.map((o) => (
          <PopOption
            key={o.value ?? 'any'}
            label={o.label}
            on={selected === o.value}
            onPress={() => {
              pop.close();
              onPick(o.value);
            }}
          />
        ))}
      </PopoverCard>
    </>
  );
}
