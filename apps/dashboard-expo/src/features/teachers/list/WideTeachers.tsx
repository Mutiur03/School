/**
 * Tablet and laptop teacher list (mockup "Teachers", wide): title with More and Add teacher; the
 * tools row (search, Designation and Sort menus from 1280px, a "Filter and sort" dialog below);
 * the show chips with the amber "no signature" button; then a table (1024px and up) or cards
 * (768 to 1023px) with sticky designation headings. A teacher opens in a side panel from 1280px
 * and in a dialog below that. Selected rows get a floating bar.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { useListMemory } from '@/navigation/page-memory';
import { PageWidth, usePagePad } from '@/components/layout/PageWidth';
import { FlatList, Image, Pressable, useWindowDimensions, View } from 'react-native';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Icon } from '@/components/ui/Icon';
import {
  ChevronDown,
  FileSpreadsheet,
  KeyRound,
  Plus,
  School,
  SlidersHorizontal,
  XIcon,
} from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { fileUrl } from '@/features/student/components';
import { Chip, CountBadge, GroupHeader, TickBox } from '@/features/students/list/parts';
import { PopoverCard, usePopover } from '@/features/students/list/Popover';
import { StudentSearch } from '@/features/students/list/SearchBox';
import { ActionRow } from '@/features/students/list/StudentDetails';
import { useMinWidth } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import {
  SHOW_CHIPS,
  attentionText,
  designationLabel,
  phoneLabel,
  signatureNote,
  teacherListItems,
  teachersText,
  type TeacherItem,
  type TeacherListItem,
} from '../model';
import { InlineTeacherFilters, TeacherFilterBody } from './FilterControls';
import { TeacherSkeletons, TeacherStateMessage, TeacherTableSkeleton } from './ListStates';
import { AttentionButton, Avatar, CardTeacherRow, TeacherTag } from './parts';
import {
  ContactButtons,
  SignatureBlock,
  TeacherFacts,
  TeacherHeader,
  teacherActions,
} from './TeacherDetails';
import type { TeachersView } from './view';

export function WideTeachers({ v }: { v: TeachersView }) {
  const table = useMinWidth('lg');
  const laptop = useMinWidth('xl');
  const pad = usePagePad();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const sel = v.selection;
  const showBulk = table && sel.count > 0;
  const showTools = v.state !== 'empty';
  const { items, headerIndices } = useMemo(
    () => teacherListItems(v.list, v.grouped),
    [v.list, v.grouped],
  );
  const panel = laptop && v.viewing ? v.viewing : null;

  const body =
    v.state === 'loading' ? (
      table ? (
        <TeacherTableSkeleton />
      ) : (
        <View className="flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white">
          <TeacherSkeletons count={10} />
        </View>
      )
    ) : v.state !== 'list' ? (
      <TeacherStateMessage v={v} wide />
    ) : table ? (
      <TeacherTable v={v} items={items} headerIndices={headerIndices} email={!panel} />
    ) : (
      <TeacherCards v={v} items={items} headerIndices={headerIndices} />
    );

  return (
    <View testID="teachers-wide" className="flex-1 bg-slate-50">
      <PageWidth inset={pad} className="flex-1">
        <View
          className="z-40 flex-row flex-wrap items-end gap-x-4 gap-y-3 pb-3 pt-5"
          style={{ paddingHorizontal: pad }}
        >
          <View className="min-w-[280px] flex-1">
            <Text weight="bold" accessibilityRole="header" className="text-[26px] leading-8">
              Teachers
            </Text>
            <Text
              accessibilityLiveRegion="polite"
              tabular
              className="text-sm leading-5 text-slate-500"
            >
              {v.subtitle}
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            <PageMenu v={v} />
            <Pressable
              testID="add-teacher"
              accessibilityRole="button"
              onPress={v.onAdd}
              className="min-h-11 flex-row items-center gap-2 rounded-[12px] bg-slate-900 px-4 hover:bg-slate-800"
            >
              <Icon icon={Plus} size={16} rawColor="#ffffff" />
              <Text weight="semibold" className="text-sm text-white">
                Add teacher
              </Text>
            </Pressable>
          </View>
        </View>

        {showTools ? (
          <>
            <View
              className="z-30 flex-row flex-wrap items-center gap-2 pb-2.5"
              style={{ paddingHorizontal: pad }}
            >
              <View className="min-w-[260px] max-w-[360px] flex-1 justify-center">
                <StudentSearch
                  value={v.query}
                  onChange={v.setQuery}
                  onClear={v.clearSearch}
                  placeholder="Name, phone or email"
                  label="Search teachers"
                  testID="teacher-search"
                />
              </View>
              {laptop ? (
                <InlineTeacherFilters
                  filters={v.filters}
                  onChange={v.setFilters}
                  designations={v.designations}
                />
              ) : (
                <Pressable
                  testID="teacher-filters"
                  accessibilityRole="button"
                  onPress={() => setFiltersOpen(true)}
                  className={cn(
                    'min-h-11 flex-row items-center gap-2 rounded-[12px] border bg-white px-3.5 hover:bg-slate-50',
                    v.nFilters ? 'border-slate-900' : 'border-slate-300',
                  )}
                >
                  <Icon icon={SlidersHorizontal} size={18} rawColor="#0f172a" />
                  <Text weight="semibold" className="text-sm">
                    Filter and sort
                  </Text>
                  <CountBadge n={v.nFilters} />
                </Pressable>
              )}
              {v.nFilters ? (
                <Pressable
                  testID="teacher-clear-filters"
                  accessibilityRole="button"
                  onPress={v.clearFilters}
                  className="min-h-11 justify-center rounded-[10px] px-2.5 hover:bg-slate-100"
                >
                  <Text weight="semibold" className="text-sm text-slate-600">
                    Clear filters
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <View
              accessibilityLabel="Show"
              className="flex-row flex-wrap items-center gap-1.5 pb-2.5"
              style={{ paddingHorizontal: pad }}
            >
              {SHOW_CHIPS.map((c) => (
                <Chip
                  key={c.value}
                  label={c.label}
                  count={v.counts[c.value]}
                  on={v.show === c.value}
                  onPress={() => v.setShow(c.value)}
                  testID={`show-${c.value}`}
                />
              ))}
              {v.attention.visible && !sel.count ? (
                <View className="ml-auto">
                  <AttentionButton
                    text={attentionText(v.attention.count, true)}
                    onShow={() => v.setShow('nosig')}
                  />
                </View>
              ) : null}
            </View>
          </>
        ) : null}

        <View
          className="min-h-0 flex-1 flex-row gap-4 pt-1"
          style={{ paddingHorizontal: pad, paddingBottom: 20 }}
        >
          <View className="min-h-0 min-w-0 flex-1">{body}</View>
          {panel ? <SidePanel v={v} i={panel} /> : null}
        </View>

        {showBulk ? <BulkBar v={v} /> : null}

        {!laptop ? <TeacherDialog v={v} /> : null}
        {!laptop ? (
          <FiltersDialog v={v} open={filtersOpen} onClose={() => setFiltersOpen(false)} />
        ) : null}
      </PageWidth>
    </View>
  );
}

/** "More ⌄": Import from Excel and Class teachers. */
function PageMenu({ v }: { v: TeachersView }) {
  const pop = usePopover();
  const items = [
    {
      id: 'import',
      label: 'Import from Excel',
      hint: 'Add many teachers from one sheet',
      icon: FileSpreadsheet,
      press: v.onImport,
    },
    {
      id: 'classteachers',
      label: 'Class teachers',
      hint: `Who leads each class in ${v.year}`,
      icon: School,
      press: v.onClassTeachers,
    },
  ];
  return (
    <>
      <Pressable
        ref={pop.ref}
        testID="teachers-more"
        accessibilityRole="button"
        accessibilityLabel="More teacher actions"
        accessibilityState={{ expanded: pop.isOpen }}
        onPress={pop.toggle}
        className="min-h-11 flex-row items-center gap-1.5 rounded-[12px] border border-slate-300 bg-white pl-3.5 pr-3 hover:bg-slate-50"
      >
        <Text weight="semibold" className="text-sm">
          More
        </Text>
        <Icon icon={ChevronDown} size={16} rawColor="#64748b" />
      </Pressable>
      <PopoverCard
        pop={pop}
        width={300}
        align="right"
        role="menu"
        label="More teacher actions"
        testID="teachers-more-menu"
      >
        {items.map((m) => (
          <ActionRow
            key={m.id}
            a={m}
            tile={false}
            testID={`teachers-more-${m.id}`}
            onPress={() => {
              pop.close();
              m.press();
            }}
          />
        ))}
      </PopoverCard>
    </>
  );
}

// Class teacher fits "CLASS TEACHER 2026" on one line.
const COL = { sel: 52, cls: 176, phone: 130, email: 220, sig: 110 } as const;

function Th({ w, children }: { w?: number; children?: ReactNode }) {
  return (
    <View
      style={w ? { width: w } : undefined}
      className={cn('px-3 py-2.5', !w && 'min-w-0 flex-1')}
    >
      {children ? (
        <Text
          weight="semibold"
          numberOfLines={1}
          className="text-xs uppercase leading-4 tracking-[0.04em] text-slate-500"
        >
          {children}
        </Text>
      ) : null}
    </View>
  );
}

function TeacherTable({
  v,
  items,
  headerIndices,
  email,
}: {
  v: TeachersView;
  items: TeacherListItem[];
  headerIndices: number[];
  email: boolean;
}) {
  const memory = useListMemory('list', JSON.stringify([v.query, v.show, v.filters]));
  const sel = v.selection;
  const renderItem = ({ item }: { item: TeacherListItem }) => {
    if (item.kind === 'header')
      return <GroupHeader tone="table" label={item.label} count={item.count} />;
    const i = item.item;
    const id = i.t.id;
    const on = sel.ids.has(id);
    const open = v.viewing?.t.id === id;
    return (
      <View
        testID={`teacher-row-${id}`}
        className={cn(
          'min-h-14 flex-row items-center border-b border-slate-100 hover:bg-slate-50',
          open ? 'bg-[#eff6ff]' : on ? 'bg-slate-100' : 'bg-white',
        )}
      >
        <View style={{ width: COL.sel }} className="px-1.5">
          <Pressable
            testID={`select-teacher-${id}`}
            accessibilityRole="checkbox"
            accessibilityLabel={`Select ${i.t.name}`}
            accessibilityState={{ checked: on }}
            onPress={() => sel.toggle(id)}
            className="h-10 w-10 items-center justify-center rounded-[8px]"
          >
            <TickBox on={on} size={20} />
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${i.t.name}`}
          onPress={() => v.openTeacher(i)}
          className="min-w-0 flex-1 flex-row items-center gap-3 px-3 py-2"
        >
          <Avatar name={i.t.name} image={i.t.image} size={36} />
          <View className="min-w-0 flex-1">
            <Text
              weight={open ? 'semibold' : 'medium'}
              numberOfLines={1}
              className="text-[15px] leading-5"
            >
              {i.t.name}
            </Text>
            <Text numberOfLines={1} className="text-[13px] leading-[17px] text-slate-500">
              {designationLabel(i.t.designation)}
            </Text>
          </View>
        </Pressable>
        <View style={{ width: COL.cls }} className="px-3">
          <Text
            numberOfLines={1}
            className={cn('text-sm', i.place ? 'text-slate-900' : 'text-slate-500')}
          >
            {i.place ?? 'None'}
          </Text>
        </View>
        <View style={{ width: COL.phone }} className="px-3">
          <Text numberOfLines={1} tabular className="text-sm text-slate-600">
            {i.t.phone ? phoneLabel(i.t.phone) : '—'}
          </Text>
        </View>
        {email ? (
          <View style={{ width: COL.email }} className="px-3">
            <Text numberOfLines={1} className="text-sm text-slate-600">
              {i.t.email || '—'}
            </Text>
          </View>
        ) : null}
        <View style={{ width: COL.sig }} className="items-start px-3">
          {i.hasSignature ? (
            <TeacherTag label="Added" tone="added" />
          ) : (
            <TeacherTag label="Missing" tone="nosig" />
          )}
        </View>
      </View>
    );
  };
  return (
    <>
      <View
        testID="teachers-table"
        className="min-h-0 flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
      >
        <View className="flex-row border-b border-slate-200 bg-slate-50">
          <Th w={COL.sel} />
          <Th>Teacher</Th>
          <Th w={COL.cls}>{`Class teacher ${v.year}`}</Th>
          <Th w={COL.phone}>Phone</Th>
          {email ? <Th w={COL.email}>Email</Th> : null}
          <Th w={COL.sig}>Signature</Th>
        </View>
        <FlatList
          {...memory}
          data={items}
          keyExtractor={(x) => x.key}
          renderItem={renderItem}
          stickyHeaderIndices={headerIndices}
          refreshing={v.refreshing}
          onRefresh={v.refresh}
        />
      </View>
      <Text className="pt-2.5 text-sm text-slate-600">{v.foot}</Text>
    </>
  );
}

function TeacherCards({
  v,
  items,
  headerIndices,
}: {
  v: TeachersView;
  items: TeacherListItem[];
  headerIndices: number[];
}) {
  const memory = useListMemory('list', JSON.stringify([v.query, v.show, v.filters]));
  return (
    <View
      testID="teachers-cards"
      className="min-h-0 flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
    >
      <FlatList
        {...memory}
        data={items}
        keyExtractor={(x) => x.key}
        stickyHeaderIndices={headerIndices}
        refreshing={v.refreshing}
        onRefresh={v.refresh}
        renderItem={({ item }) =>
          item.kind === 'header' ? (
            <GroupHeader label={item.label} count={item.count} />
          ) : (
            <CardTeacherRow
              i={item.item}
              grouped={v.grouped}
              open={v.viewing?.t.id === item.item.t.id}
              selecting={false}
              selected={false}
              onPress={() => v.openTeacher(item.item)}
            />
          )
        }
        ListFooterComponent={
          <Text className="px-4 py-3.5 text-center text-[13px] text-slate-500">{v.foot}</Text>
        }
      />
    </View>
  );
}

/** More (menu above) and Edit details, under the panel and the dialog. */
function DetailsFooter({ v, i, dialog }: { v: TeachersView; i: TeacherItem; dialog?: boolean }) {
  const pop = usePopover();
  return (
    <View
      className={cn(
        'flex-row gap-2 border-t border-slate-200 pt-3',
        dialog ? 'px-5 pb-5' : 'px-4 pb-4',
      )}
    >
      <Pressable
        ref={pop.ref}
        testID="teacher-more"
        accessibilityRole="button"
        accessibilityState={{ expanded: pop.isOpen }}
        onPress={pop.toggle}
        className="min-h-12 justify-center rounded-[12px] border border-slate-300 bg-white px-4 hover:bg-slate-50"
      >
        <Text weight="semibold" className="text-[15px]">
          More
        </Text>
      </Pressable>
      <Pressable
        testID="teacher-edit"
        accessibilityRole="button"
        onPress={() => v.onEdit(i)}
        className="min-h-12 flex-1 items-center justify-center rounded-[12px] bg-slate-900 hover:bg-slate-800"
      >
        <Text weight="semibold" className="text-[15px] text-white">
          Edit details
        </Text>
      </Pressable>
      <PopoverCard
        pop={pop}
        width={330}
        above
        role="menu"
        label={`Actions for ${i.t.name}`}
        testID="teacher-actions"
      >
        {teacherActions(i, v.year).map((a) => (
          <ActionRow
            key={a.id}
            a={a}
            tile={false}
            testID={`teacher-action-${a.id}`}
            onPress={() => {
              pop.close();
              v.onAction(a.id, i);
            }}
          />
        ))}
      </PopoverCard>
    </View>
  );
}

function SidePanel({ v, i }: { v: TeachersView; i: TeacherItem }) {
  return (
    <View
      testID="teacher-details"
      accessibilityLabel={i.t.name}
      className="min-h-0 w-[400px] shrink-0 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
    >
      <View className="gap-3.5 px-4 pb-3 pt-4">
        <TeacherHeader i={i} size={64} onClose={v.closeTeacher} />
        <ContactButtons i={i} />
      </View>
      <ScrollView className="min-h-0 flex-1" contentContainerClassName="px-4 pb-3">
        <TeacherFacts i={i} year={v.year} />
        <SignatureBlock i={i} height={84} onAdd={() => v.onEdit(i)} />
      </ScrollView>
      <DetailsFooter v={v} i={i} />
    </View>
  );
}

/** Tablet dialog: "Signature" beside the 64px image, or the amber line. */
function SignatureRow({ i }: { i: TeacherItem }) {
  const url = fileUrl(i.t.signature);
  return (
    <View testID="teacher-signature" className="flex-row items-center gap-3 pt-3">
      <Text className="w-[120px] shrink-0 text-sm text-slate-500">Signature</Text>
      {url ? (
        <View className="h-16 flex-1 items-center justify-center rounded-[12px] border border-slate-200 p-1.5">
          <Image
            source={{ uri: url }}
            resizeMode="contain"
            accessibilityLabel={`${i.t.name}’s signature`}
            className="h-full w-full"
          />
        </View>
      ) : (
        <Text className="flex-1 text-sm leading-5 text-[#7b3306]">{signatureNote(i)}</Text>
      )}
    </View>
  );
}

function TeacherDialog({ v }: { v: TeachersView }) {
  const win = useWindowDimensions();
  const i = v.viewing;
  return (
    <AnimatedModal
      visible={i !== null}
      onRequestClose={v.closeTeacher}
      variant="center"
      scrimOpacity={0.45}
    >
      <View className="flex-1 items-center justify-center">
        <Pressable
          accessibilityLabel="Close"
          className="absolute inset-0"
          onPress={v.closeTeacher}
        />
        {i ? (
          <View
            testID="teacher-details"
            accessibilityViewIsModal
            className="w-[520px] max-w-[94%] overflow-hidden rounded-[20px] bg-white"
            style={{
              maxHeight: win.height - 48,
              boxShadow: '0 24px 48px -16px rgba(15, 23, 42, 0.45)',
            }}
          >
            <View className="gap-3.5 px-5 pb-3 pt-5">
              <TeacherHeader i={i} size={64} closeSize={44} onClose={v.closeTeacher} />
              <ContactButtons i={i} />
            </View>
            <ScrollView className="shrink" contentContainerClassName="px-5 pb-3">
              <TeacherFacts wide i={i} year={v.year} />
              <SignatureRow i={i} />
            </ScrollView>
            <DetailsFooter dialog v={v} i={i} />
          </View>
        ) : null}
      </View>
    </AnimatedModal>
  );
}

function FiltersDialog({
  v,
  open,
  onClose,
}: {
  v: TeachersView;
  open: boolean;
  onClose: () => void;
}) {
  const win = useWindowDimensions();
  return (
    <AnimatedModal visible={open} onRequestClose={onClose} variant="center" scrimOpacity={0.45}>
      <View className="flex-1 items-center justify-center">
        <Pressable accessibilityLabel="Close" className="absolute inset-0" onPress={onClose} />
        <View
          testID="teachers-filter-dialog"
          accessibilityViewIsModal
          className="w-[520px] max-w-[94%] rounded-[20px] bg-white px-6 py-5"
          style={{
            maxHeight: win.height - 48,
            boxShadow: '0 24px 48px -16px rgba(15, 23, 42, 0.45)',
          }}
        >
          <View className="flex-row items-center justify-between pb-[18px]">
            <Text weight="semibold" accessibilityRole="header" className="text-xl">
              Filter and sort
            </Text>
            <Pressable
              testID="filters-clear"
              accessibilityRole="button"
              disabled={!v.nFilters}
              onPress={v.clearFilters}
              className="min-h-11 justify-center px-1.5"
            >
              <Text
                weight="semibold"
                className={cn('text-[15px]', v.nFilters ? 'text-slate-900' : 'text-slate-400')}
              >
                Clear all
              </Text>
            </Pressable>
          </View>
          <ScrollView className="shrink">
            <TeacherFilterBody
              sortAsChips
              filters={v.filters}
              onChange={v.setFilters}
              designations={v.designations}
            />
          </ScrollView>
          <Pressable
            testID="filters-show"
            accessibilityRole="button"
            onPress={onClose}
            className="mt-[18px] min-h-[52px] items-center justify-center rounded-[12px] bg-slate-900"
          >
            <Text weight="semibold" className="text-[15px] text-white">
              {`Show ${teachersText(v.list.length)}`}
            </Text>
          </Pressable>
        </View>
      </View>
    </AnimatedModal>
  );
}

function BulkBar({ v }: { v: TeachersView }) {
  const sel = v.selection;
  return (
    <View pointerEvents="box-none" className="absolute bottom-5 left-0 right-0 z-40 items-center">
      <View
        testID="teachers-bulk-bar"
        accessibilityRole="toolbar"
        accessibilityLabel="Selected teachers"
        className="flex-row items-center gap-2 rounded-[16px] bg-slate-900 py-2 pl-4 pr-2"
        style={{ boxShadow: '0 16px 32px -12px rgba(15, 23, 42, 0.6)' }}
      >
        <Text
          weight="semibold"
          accessibilityLiveRegion="polite"
          className="pr-1 text-[15px] text-white"
        >
          {sel.count.toLocaleString('en-US')} selected
        </Text>
        <Pressable
          testID="select-all"
          accessibilityRole="button"
          onPress={sel.allOn ? sel.clear : sel.selectAll}
          className="min-h-10 justify-center rounded-[10px] px-3"
        >
          <Text weight="semibold" className="text-sm text-slate-300 underline">
            {sel.allOn ? 'Select none' : `Select all ${sel.total.toLocaleString('en-US')}`}
          </Text>
        </Pressable>
        <Pressable
          testID="bulk-rotate"
          accessibilityRole="button"
          disabled={sel.busy}
          onPress={sel.onPasswords}
          className={cn(
            'min-h-10 flex-row items-center gap-2 rounded-[10px] bg-slate-800 px-3.5',
            sel.busy && 'opacity-60',
          )}
        >
          <Icon icon={KeyRound} size={16} rawColor="#ffffff" />
          <Text weight="semibold" className="text-sm text-white">
            New passwords
          </Text>
        </Pressable>
        <Pressable
          testID="bulk-clear"
          accessibilityRole="button"
          accessibilityLabel="Clear selection"
          onPress={sel.clear}
          className="h-10 w-10 items-center justify-center rounded-[10px]"
        >
          <Icon icon={XIcon} size={18} rawColor="#ffffff" />
        </Pressable>
      </View>
    </View>
  );
}
