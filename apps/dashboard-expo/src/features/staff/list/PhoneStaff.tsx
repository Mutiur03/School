/**
 * Staff on phones (mockup "Staff list", phone boards): search with a designation filter, the
 * All / No photo chips, the list grouped by designation with sticky headings and a Call button
 * on each row, the person in a sheet, their More actions, and an Add staff button.
 */
import { useState } from 'react';
import { useListMemory } from '@/navigation/page-memory';
import { FlatList, Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Plus, SlidersHorizontal } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { ListSheet, SheetButton } from '@/features/students/list/ListSheet';
import { Chip, CountBadge, GroupHeader, TickBox } from '@/features/students/list/parts';
import { StudentSearch } from '@/features/students/list/SearchBox';
import { ActionRow } from '@/features/students/list/StudentDetails';
import { cn } from '@/lib/utils';
import { STAFF_SHOW_CHIPS, type StaffListItem } from '../model';
import {
  DetailsBar,
  EditButton,
  PhotoNote,
  StaffContact,
  StaffFacts,
  StaffHeader,
  StaffListRow,
  StaffSkeletons,
  StaffStateMessage,
  staffActions,
} from './parts';
import { stateButtons, stateText, type StaffView } from './view';

/** Designation tick list with counts (phone sheet and tablet dialog). */
export function DesignationTicks({
  value,
  options,
  onChange,
}: {
  value: readonly string[];
  options: StaffView['designationCounts'];
  onChange: (v: string[]) => void;
}) {
  return (
    <View accessibilityRole="list">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <Pressable
            key={o.value}
            testID={`staff-designation-${o.value}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])}
            className="min-h-[52px] flex-row items-center gap-3 border-t border-slate-100 px-1 active:bg-slate-50"
          >
            <TickBox on={on} size={20} />
            <Text className="flex-1 text-base">{o.value}</Text>
            <Text tabular className="text-sm text-slate-400">
              {o.count.toLocaleString('en-US')}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function PhoneStaff({ v }: { v: StaffView }) {
  const memory = useListMemory('list', JSON.stringify([v.query, v.show, v.designations]));
  const [sheet, setSheet] = useState<'actions' | 'filter' | null>(null);
  const [draft, setDraft] = useState<string[]>([]);
  const s = v.viewing;
  const n = v.designations.length;

  const renderItem = ({ item }: { item: StaffListItem }) =>
    item.kind === 'header' ? (
      <GroupHeader label={item.label} count={item.count} />
    ) : (
      <StaffListRow s={item.s} onPress={() => v.open(item.s)} />
    );

  const openFilter = () => {
    setDraft(v.designations);
    setSheet('filter');
  };
  const draftShown = v.designationCounts
    .filter((d) => !draft.length || draft.includes(d.value))
    .reduce((a, d) => a + d.count, 0);

  return (
    <View testID="staff-phone" className="flex-1 bg-white">
      {v.state === 'empty' ? null : (
        <>
          <View className="flex-row items-center gap-2 px-3 pb-1.5 pt-2.5">
            <View className="min-w-0 flex-1 justify-center">
              <StudentSearch
                value={v.query}
                onChange={v.setQuery}
                onClear={v.clearSearch}
                filled
                placeholder="Search name or phone"
                label="Search staff"
                testID="staff-search"
              />
            </View>
            <Pressable
              testID="staff-filter"
              accessibilityRole="button"
              accessibilityLabel={n ? `Filter by designation, ${n} on` : 'Filter by designation'}
              onPress={openFilter}
              className={cn(
                'h-11 w-11 items-center justify-center rounded-[12px] border bg-white',
                n ? 'border-slate-900' : 'border-slate-300',
              )}
            >
              <Icon icon={SlidersHorizontal} size={20} rawColor="#0f172a" />
              <CountBadge n={n} floating />
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="max-h-[52px] grow-0"
            contentContainerClassName="gap-1.5 px-3 py-1.5"
            accessibilityLabel="Show"
          >
            {STAFF_SHOW_CHIPS.map((c) => (
              <Chip
                key={c.value}
                label={c.label}
                count={v.counts[c.value]}
                on={v.show === c.value}
                onPress={() => v.setShow(c.value)}
                testID={`staff-show-${c.value}`}
              />
            ))}
          </ScrollView>
        </>
      )}

      <View className="flex-1">
        {v.state === 'loading' ? (
          <StaffSkeletons />
        ) : v.state !== 'list' ? (
          <ScrollView
            contentContainerClassName={cn('grow', v.state === 'empty' && 'justify-center pb-16')}
          >
            <StaffStateMessage kind={v.state} {...stateText(v)} buttons={stateButtons(v)} />
          </ScrollView>
        ) : (
          <FlatList
            {...memory}
            testID="staff-list"
            data={v.items}
            keyExtractor={(x) => x.key}
            renderItem={renderItem}
            stickyHeaderIndices={v.headerIndices}
            refreshing={v.refreshing}
            onRefresh={v.refresh}
            ListFooterComponent={<View style={{ height: 96 }} />}
          />
        )}
      </View>

      {v.state === 'list' || v.state === 'nomatch' ? (
        <Pressable
          testID="add-staff"
          accessibilityRole="button"
          onPress={v.onAdd}
          className="absolute bottom-5 right-4 min-h-[52px] flex-row items-center gap-2 rounded-[16px] bg-slate-900 px-[18px] active:opacity-90"
          style={{ boxShadow: '0 8px 20px rgba(15, 23, 42, 0.25)' }}
        >
          <Icon icon={Plus} size={18} rawColor="#ffffff" />
          <Text weight="semibold" className="text-[15px] text-white">
            Add staff
          </Text>
        </Pressable>
      ) : null}

      {/* The person */}
      <ListSheet
        testID="staff-details"
        open={s !== null && sheet !== 'actions'}
        onClose={v.close}
        header={
          s ? (
            <View className="gap-3.5">
              <DetailsBar label="" onMore={() => setSheet('actions')} onClose={v.close} />
              <StaffHeader s={s} />
              <StaffContact s={s} tall />
            </View>
          ) : null
        }
      >
        {s ? (
          <View className="gap-3.5 pb-2">
            <StaffFacts s={s} />
            <PhotoNote s={s} />
            <EditButton tall onPress={() => v.onAction('edit', s)} />
          </View>
        ) : null}
      </ListSheet>

      {/* More */}
      <ListSheet
        testID="staff-actions"
        open={sheet === 'actions' && s !== null}
        onClose={() => setSheet(null)}
        title={s?.name ?? ''}
        footer={<SheetButton grow label="Back" onPress={() => setSheet(null)} />}
      >
        {s
          ? staffActions(s).map((a) => (
              <ActionRow
                key={a.id}
                a={a}
                testID={`staff-action-${a.id}`}
                onPress={() => {
                  setSheet(null);
                  v.onAction(a.id, s);
                }}
              />
            ))
          : null}
      </ListSheet>

      {/* Designation filter */}
      <ListSheet
        testID="staff-filter-sheet"
        open={sheet === 'filter'}
        onClose={() => setSheet(null)}
        title="Designation"
        footer={
          <>
            <SheetButton label="Clear" onPress={() => setDraft([])} testID="staff-filter-clear" />
            <SheetButton
              grow
              primary
              testID="staff-filter-show"
              label={`Show ${draftShown.toLocaleString('en-US')} staff`}
              onPress={() => {
                v.setDesignations(draft);
                setSheet(null);
              }}
            />
          </>
        }
      >
        <DesignationTicks value={draft} options={v.designationCounts} onChange={setDraft} />
      </ListSheet>
    </View>
  );
}
