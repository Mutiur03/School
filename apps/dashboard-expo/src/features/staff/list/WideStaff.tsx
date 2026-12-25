/**
 * Staff on tablets and laptops (mockup "Staff list"). Tablets (768–1023px): grouped rows in a card
 * and the person in a dialog. Laptops (1024px and up): a table grouped by designation (Staff,
 * Phone, Email), and from 1280px the person in a 400px side panel; narrower, in the dialog.
 */
import { useState, type ReactNode } from 'react';
import { useListMemory } from '@/navigation/page-memory';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { PageWidth, usePagePad } from '@/components/layout/PageWidth';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Icon } from '@/components/ui/Icon';
import { Plus, SlidersHorizontal } from '@/components/ui/icons';
import { MultiSelect } from '@/components/ui/MultiSelect';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { Chip, CountBadge, GroupHeader } from '@/features/students/list/parts';
import { PopoverCard, usePopover } from '@/features/students/list/Popover';
import { StudentSearch } from '@/features/students/list/SearchBox';
import { ActionRow } from '@/features/students/list/StudentDetails';
import { useMinWidth } from '@/hooks/useBreakpoint';
import type { StaffRow } from '@/lib/api';
import { cn } from '@/lib/utils';
import { STAFF_SHOW_CHIPS, phoneLabel, type StaffListItem } from '../model';
import {
  Avatar,
  DetailsBar,
  EditButton,
  NoPhotoTag,
  PhotoNote,
  StaffContact,
  StaffFacts,
  StaffHeader,
  StaffListRow,
  StaffSkeletons,
  StaffStateMessage,
  staffActions,
} from './parts';
import { DesignationTicks } from './PhoneStaff';
import { stateButtons, stateText, type StaffView } from './view';

const COL = { phone: 140, email: 220 } as const;

export function WideStaff({ v }: { v: StaffView }) {
  const table = useMinWidth('lg');
  const laptop = useMinWidth('xl');
  const pad = usePagePad();
  const [filterOpen, setFilterOpen] = useState(false);
  const panel = laptop && v.viewing ? v.viewing : null;
  const tools = v.state !== 'empty';

  const body =
    v.state === 'loading' ? (
      <View className="flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white">
        <StaffSkeletons count={10} />
      </View>
    ) : v.state !== 'list' ? (
      <StaffStateMessage wide kind={v.state} {...stateText(v)} buttons={stateButtons(v)} />
    ) : table ? (
      <StaffTable v={v} />
    ) : (
      <StaffCards v={v} />
    );

  return (
    <View testID="staff-wide" className="flex-1 flex-row bg-slate-50">
      <View className="min-w-0 flex-1">
        <PageWidth inset={pad} className="flex-1">
          <View
            className="z-40 flex-row flex-wrap items-end gap-x-4 gap-y-3 pb-4 pt-6"
            style={{ paddingHorizontal: pad }}
          >
            <View className="min-w-[240px] flex-1">
              <Text weight="bold" accessibilityRole="header" className="text-[26px] leading-8">
                Staff
              </Text>
              <Text
                accessibilityLiveRegion="polite"
                tabular
                className="text-sm leading-5 text-slate-500"
              >
                {v.subtitle}
              </Text>
            </View>
            <Pressable
              testID="add-staff"
              accessibilityRole="button"
              onPress={v.onAdd}
              className="min-h-11 flex-row items-center gap-2 rounded-[10px] bg-slate-900 px-4 hover:bg-slate-800"
            >
              <Icon icon={Plus} size={16} rawColor="#ffffff" />
              <Text weight="semibold" className="text-sm text-white">
                Add staff
              </Text>
            </Pressable>
          </View>

          {tools ? (
            table ? (
              <View
                className="z-30 flex-row flex-wrap items-center gap-2.5 pb-4"
                style={{ paddingHorizontal: pad }}
              >
                <View className="min-w-[220px] max-w-[420px] flex-1 justify-center">
                  <Search v={v} />
                </View>
                <MultiSelect
                  label="Designation"
                  allLabel="Designation: All"
                  value={v.designations}
                  onChange={v.setDesignations}
                  options={v.designationCounts.map((d) => ({ value: d.value, label: d.value }))}
                  className="w-52"
                  testID="staff-designation"
                />
                <View className="ml-auto flex-row gap-2">
                  <ShowChips v={v} />
                </View>
              </View>
            ) : (
              <View className="gap-3 pb-4" style={{ paddingHorizontal: pad }}>
                <View className="flex-row items-center gap-2.5">
                  <View className="min-w-0 flex-1 justify-center">
                    <Search v={v} />
                  </View>
                  <Pressable
                    testID="staff-filter"
                    accessibilityRole="button"
                    onPress={() => setFilterOpen(true)}
                    className={cn(
                      'min-h-11 flex-row items-center gap-2 rounded-[10px] border bg-white px-3.5',
                      v.designations.length ? 'border-slate-900' : 'border-slate-300',
                    )}
                  >
                    <Icon icon={SlidersHorizontal} size={16} rawColor="#0f172a" />
                    <Text weight="semibold" className="text-sm">
                      Designation
                    </Text>
                    <CountBadge n={v.designations.length} />
                  </Pressable>
                </View>
                <View className="flex-row gap-2">
                  <ShowChips v={v} />
                </View>
              </View>
            )
          ) : null}

          <View className="min-h-0 flex-1" style={{ paddingHorizontal: pad, paddingBottom: 20 }}>
            {body}
          </View>
        </PageWidth>
      </View>
      {panel ? <SidePanel v={v} s={panel} /> : null}
      {!laptop ? <StaffDialog v={v} /> : null}
      {!table ? (
        <FilterDialog v={v} open={filterOpen} onClose={() => setFilterOpen(false)} />
      ) : null}
    </View>
  );
}

function Search({ v }: { v: StaffView }) {
  return (
    <StudentSearch
      value={v.query}
      onChange={v.setQuery}
      onClear={v.clearSearch}
      placeholder="Search name, phone or email"
      label="Search staff"
      testID="staff-search"
    />
  );
}

function ShowChips({ v }: { v: StaffView }) {
  return (
    <>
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
    </>
  );
}

function Th({ w, children }: { w?: number; children: ReactNode }) {
  return (
    <View style={w ? { width: w } : { flex: 1 }} className={cn('py-2.5', !w && 'min-w-0')}>
      <Text
        weight="semibold"
        numberOfLines={1}
        className="text-xs uppercase leading-4 tracking-[0.04em] text-slate-500"
      >
        {children}
      </Text>
    </View>
  );
}

function StaffTable({ v }: { v: StaffView }) {
  const memory = useListMemory('list', JSON.stringify([v.query, v.show, v.designations]));
  const renderItem = ({ item }: { item: StaffListItem }) => {
    if (item.kind === 'header')
      return <GroupHeader tone="table" label={item.label} count={item.count} />;
    const s = item.s;
    const open = v.viewing?.id === s.id;
    return (
      <Pressable
        testID={`staff-row-${s.id}`}
        accessibilityRole="button"
        accessibilityLabel={`Open ${s.name}`}
        onPress={() => v.open(s)}
        className={cn(
          'min-h-[60px] flex-row items-center gap-3 border-b border-slate-100 px-4 hover:bg-slate-50',
          open ? 'bg-slate-50' : 'bg-white',
        )}
        style={open ? { boxShadow: 'inset 3px 0 0 #0f172a' } : undefined}
      >
        <View style={{ flex: 1 }} className="min-w-0 flex-row items-center gap-3">
          <Avatar name={s.name} image={s.image} size={36} />
          <View className="min-w-0 flex-1">
            <View className="flex-row items-center gap-2">
              <Text weight="semibold" numberOfLines={1} className="shrink text-sm leading-5">
                {s.name}
              </Text>
              {s.image ? null : <NoPhotoTag />}
            </View>
            <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
              {s.address?.trim() || 'No address'}
            </Text>
          </View>
        </View>
        <Text tabular numberOfLines={1} style={{ width: COL.phone }} className="text-sm">
          {s.phone ? phoneLabel(s.phone) : '—'}
        </Text>
        <Text
          numberOfLines={1}
          style={{ width: COL.email }}
          className={cn('text-sm', !s.email && 'text-slate-400')}
        >
          {s.email || '—'}
        </Text>
      </Pressable>
    );
  };
  return (
    <View
      testID="staff-table"
      className="min-h-0 flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
    >
      <View className="flex-row gap-3 border-b border-slate-200 bg-slate-50 px-4">
        <Th>Staff</Th>
        <Th w={COL.phone}>Phone</Th>
        <Th w={COL.email}>Email</Th>
      </View>
      <FlatList
        {...memory}
        data={v.items}
        keyExtractor={(x) => x.key}
        renderItem={renderItem}
        stickyHeaderIndices={v.headerIndices}
        refreshing={v.refreshing}
        onRefresh={v.refresh}
      />
    </View>
  );
}

function StaffCards({ v }: { v: StaffView }) {
  const memory = useListMemory('list', JSON.stringify([v.query, v.show, v.designations]));
  return (
    <View
      testID="staff-cards"
      className="min-h-0 flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
    >
      <FlatList
        {...memory}
        data={v.items}
        keyExtractor={(x) => x.key}
        stickyHeaderIndices={v.headerIndices}
        refreshing={v.refreshing}
        onRefresh={v.refresh}
        renderItem={({ item }) =>
          item.kind === 'header' ? (
            <GroupHeader label={item.label} count={item.count} />
          ) : (
            <StaffListRow
              s={item.s}
              open={v.viewing?.id === item.s.id}
              onPress={() => v.open(item.s)}
            />
          )
        }
      />
    </View>
  );
}

/** The person's details with the More menu (panel and dialog share it). */
function Details({ v, s, closeLabel }: { v: StaffView; s: StaffRow; closeLabel?: string }) {
  const pop = usePopover();
  return (
    <>
      <View className="border-b border-slate-100 py-1.5 pl-4 pr-2">
        <DetailsBar
          label={closeLabel}
          moreRef={pop.ref}
          moreOpen={pop.isOpen}
          onMore={pop.toggle}
          onClose={v.close}
        />
      </View>
      <ScrollView className="min-h-0 shrink" contentContainerClassName="gap-4 p-5">
        <StaffHeader s={s} size={72} />
        <StaffContact s={s} />
        <StaffFacts s={s} />
        <PhotoNote s={s} />
        <EditButton onPress={() => v.onAction('edit', s)} />
      </ScrollView>
      <PopoverCard
        pop={pop}
        width={300}
        align="right"
        role="menu"
        label={`Actions for ${s.name}`}
        testID="staff-actions"
      >
        {staffActions(s).map((a) => (
          <ActionRow
            key={a.id}
            a={a}
            tile={false}
            testID={`staff-action-${a.id}`}
            onPress={() => {
              pop.close();
              v.onAction(a.id, s);
            }}
          />
        ))}
      </PopoverCard>
    </>
  );
}

function SidePanel({ v, s }: { v: StaffView; s: StaffRow }) {
  return (
    <View
      testID="staff-details"
      accessibilityLabel={s.name}
      className="w-[400px] shrink-0 border-l border-slate-200 bg-white"
    >
      <Details v={v} s={s} />
    </View>
  );
}

function Modal({
  open,
  onClose,
  children,
  testID,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  testID: string;
}) {
  const win = useWindowDimensions();
  return (
    <AnimatedModal visible={open} onRequestClose={onClose} variant="center" scrimOpacity={0.45}>
      <View className="flex-1 items-center justify-center">
        <Pressable accessibilityLabel="Close" className="absolute inset-0" onPress={onClose} />
        {open ? (
          <View
            testID={testID}
            accessibilityViewIsModal
            className="w-[480px] max-w-[94%] overflow-hidden rounded-[16px] bg-white"
            style={{ maxHeight: win.height - 48, boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)' }}
          >
            {children}
          </View>
        ) : null}
      </View>
    </AnimatedModal>
  );
}

function StaffDialog({ v }: { v: StaffView }) {
  return (
    <Modal open={v.viewing !== null} onClose={v.close} testID="staff-details">
      {v.viewing ? <Details v={v} s={v.viewing} /> : null}
    </Modal>
  );
}

function FilterDialog({ v, open, onClose }: { v: StaffView; open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} testID="staff-filter-dialog">
      <View className="px-5 pb-2 pt-5">
        <Text weight="bold" accessibilityRole="header" className="pb-2 text-lg">
          Designation
        </Text>
        <DesignationTicks
          value={v.designations}
          options={v.designationCounts}
          onChange={v.setDesignations}
        />
      </View>
      <View className="flex-row gap-2 border-t border-slate-200 px-5 py-4">
        <Pressable
          testID="staff-filter-clear"
          accessibilityRole="button"
          onPress={() => v.setDesignations([])}
          className="min-h-12 flex-1 items-center justify-center rounded-[10px] border border-slate-300"
        >
          <Text weight="semibold" className="text-[15px]">
            Clear
          </Text>
        </Pressable>
        <Pressable
          testID="staff-filter-show"
          accessibilityRole="button"
          onPress={onClose}
          className="min-h-12 items-center justify-center rounded-[10px] bg-slate-900"
          style={{ flex: 2 }}
        >
          <Text weight="semibold" className="text-[15px] text-white">
            {`Show ${v.list.length.toLocaleString('en-US')} staff`}
          </Text>
        </Pressable>
      </View>
    </Modal>
  );
}
