/**
 * Teacher filters (mockup "Teachers"): Designation chips ("Any" and the designations in use,
 * with counts) and Sort by (Designation, Name A to Z, Newest added). Phones show them in a
 * sheet and tablets in a dialog (`TeacherFilterBody`); laptops (1280px and up) put Designation
 * and Sort menus in the tools row (`InlineTeacherFilters`).
 */
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { ChevronDown } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { Chip } from '@/features/students/list/parts';
import { PopOption, PopoverCard, usePopover } from '@/features/students/list/Popover';
import { cn } from '@/lib/utils';
import { SORTS, type TeacherFilters } from '../model';

export function TeacherFilterBody({
  filters: f,
  onChange,
  designations,
  sortAsChips,
}: {
  filters: TeacherFilters;
  onChange: (next: TeacherFilters) => void;
  designations: readonly { value: string; count: number }[];
  /** Tablet dialog: Sort by as chips, like Designation. */
  sortAsChips?: boolean;
}) {
  const total = designations.reduce((sum, d) => sum + d.count, 0);
  return (
    <View className={cn('pb-1', sortAsChips ? 'gap-[18px]' : 'gap-5')}>
      <View className="gap-2">
        <View className="flex-row items-baseline justify-between">
          <Text weight="semibold" className="text-sm leading-[19px]">
            Designation
          </Text>
          {sortAsChips ? null : <Text className="text-xs text-slate-500">From your teachers</Text>}
        </View>
        <View className="flex-row flex-wrap gap-1.5" accessibilityLabel="Designation">
          <Chip
            label={sortAsChips ? 'Any designation' : 'Any'}
            count={sortAsChips ? total : undefined}
            on={!f.des}
            onPress={() => onChange({ ...f, des: null })}
            testID="filter-des-any"
          />
          {designations.map((d) => (
            <Chip
              key={d.value}
              label={d.value}
              count={d.count}
              on={f.des === d.value}
              onPress={() => onChange({ ...f, des: d.value })}
              testID={`filter-des-${d.value}`}
            />
          ))}
        </View>
      </View>
      <View className={sortAsChips ? 'gap-1' : 'gap-0.5'}>
        <Text weight="semibold" className={cn('text-sm leading-[19px]', !sortAsChips && 'pb-1')}>
          {sortAsChips ? 'Sort' : 'Sort by'}
        </Text>
        {sortAsChips ? (
          <View className="flex-row flex-wrap gap-1.5 pt-1" accessibilityLabel="Sort by">
            {SORTS.map((o) => (
              <Chip
                key={o.value}
                label={o.label}
                on={f.sort === o.value}
                onPress={() => onChange({ ...f, sort: o.value })}
                testID={`filter-sort-${o.value}`}
              />
            ))}
          </View>
        ) : (
          <View accessibilityRole="radiogroup" accessibilityLabel="Sort by">
            {SORTS.map((o) => {
              const on = f.sort === o.value;
              return (
                <Pressable
                  key={o.value}
                  testID={`filter-sort-${o.value}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => onChange({ ...f, sort: o.value })}
                  className="min-h-12 flex-row items-center gap-3 border-b border-slate-100 px-0.5"
                >
                  <View
                    className={cn(
                      'h-[22px] w-[22px] rounded-full',
                      on ? 'border-[7px] border-slate-900' : 'border-2 border-slate-300',
                    )}
                  />
                  <Text weight={on ? 'semibold' : 'regular'} className="flex-1 text-[15px]">
                    {o.label}
                  </Text>
                  {o.hint ? <Text className="text-[13px] text-slate-500">{o.hint}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

/** "Designation  Any ⌄" style button: grey label, bold value. */
function MenuButton({
  pop,
  label,
  value,
  on,
  testID,
}: {
  pop: ReturnType<typeof usePopover>;
  label: string;
  value: string;
  on: boolean;
  testID: string;
}) {
  return (
    <Pressable
      ref={pop.ref}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      accessibilityState={{ expanded: pop.isOpen }}
      onPress={pop.toggle}
      className={cn(
        'h-11 flex-row items-center gap-1.5 rounded-[12px] border bg-white px-3 hover:bg-slate-50',
        on ? 'border-slate-900' : 'border-slate-300',
      )}
    >
      <Text className="text-sm text-slate-500">{label}</Text>
      <Text weight="semibold" numberOfLines={1} className="max-w-[180px] text-sm">
        {value}
      </Text>
      <Icon icon={ChevronDown} size={16} rawColor="#475569" />
    </Pressable>
  );
}

export function InlineTeacherFilters({
  filters: f,
  onChange,
  designations,
}: {
  filters: TeacherFilters;
  onChange: (next: TeacherFilters) => void;
  designations: readonly { value: string; count: number }[];
}) {
  const des = usePopover();
  const sort = usePopover();
  const sortLabel = SORTS.find((s) => s.value === f.sort)?.short ?? 'Designation';
  return (
    <>
      <MenuButton
        pop={des}
        label="Designation"
        value={f.des ?? 'Any'}
        on={!!f.des}
        testID="filter-designation"
      />
      <PopoverCard pop={des} width={260} label="Designation" testID="filter-designation-menu">
        <PopOption
          label="Any designation"
          hint={designations.reduce((sum, d) => sum + d.count, 0).toLocaleString('en-US')}
          on={!f.des}
          onPress={() => {
            des.close();
            onChange({ ...f, des: null });
          }}
        />
        {designations.map((d) => (
          <PopOption
            key={d.value}
            label={d.value}
            hint={d.count.toLocaleString('en-US')}
            on={f.des === d.value}
            onPress={() => {
              des.close();
              onChange({ ...f, des: d.value });
            }}
          />
        ))}
      </PopoverCard>
      <MenuButton
        pop={sort}
        label="Sort"
        value={sortLabel}
        on={f.sort !== 'des'}
        testID="filter-sort"
      />
      <PopoverCard pop={sort} width={260} label="Sort" testID="filter-sort-menu">
        {SORTS.map((s) => (
          <PopOption
            key={s.value}
            label={s.label}
            on={f.sort === s.value}
            onPress={() => {
              sort.close();
              onChange({ ...f, sort: s.value });
            }}
          />
        ))}
      </PopoverCard>
    </>
  );
}
