/**
 * Tablet and laptop student list (mockup "Student list", wide): title with Session, Import and
 * Add student; the tools row (search, filters inline from 1280px, a "Filter and sort" dialog
 * below); class and section chips with counts; then a table (1024px and up, 50 per page) or
 * cards (768 to 1023px, loading as you scroll) with sticky class headings. A student opens in a
 * side panel from 1280px and in a dialog below that. Selected rows get a floating bar.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { useListMemory } from '@/navigation/page-memory';
import { PageWidth, usePagePad } from '@/components/layout/PageWidth';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Icon } from '@/components/ui/Icon';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Plus,
  SlidersHorizontal,
  XIcon,
} from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { useMinWidth } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import type { StudentRow } from '@/lib/api';
import { FilterBody, InlineFilters } from './FilterControls';
import { StudentSearch } from './SearchBox';
import { StateMessage, TableSkeleton, RowSkeletons } from './ListStates';
import { groupLine, listItems, shortPlace, type ListItem } from './model';
import {
  CardStudentRow,
  Chip,
  CountBadge,
  GROUP_TONE,
  GroupHeader,
  Initial,
  RowTagPill,
  TickBox,
} from './parts';
import { PopOption, PopoverCard, usePopover } from '@/components/ui/Popover';
import {
  ActionRow,
  AttendanceTab,
  DetailsHeader,
  DetailTabs,
  FactsList,
  studentActions,
} from './StudentDetails';
import { rowTag } from './model';
import type { StudentsView } from './view';

const COLS = {
  sel: '5%',
  student: '35%',
  roll: '8%',
  place: '14%',
  group: '20%',
  phone: '18%',
} as const;

export function WideStudents({ v }: { v: StudentsView }) {
  const table = useMinWidth('lg');
  const laptop = useMinWidth('xl');
  const pad = usePagePad();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const sel = v.selection;
  // On an own class its chip says class and section, so the section row stays away.
  const onMine = v.mine.some((m) => m.on);
  const showBulk = !v.readOnly && sel.count > 0;
  const showTools = v.state !== 'empty' && v.state !== 'error';
  const { items, headerIndices } = useMemo(
    () => listItems(v.rows, v.grouped, v.groupCounts),
    [v.rows, v.grouped, v.groupCounts],
  );

  const body =
    v.state === 'loading' ? (
      table ? (
        <TableSkeleton />
      ) : (
        <View className="flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white">
          <RowSkeletons count={10} />
        </View>
      )
    ) : v.state !== 'list' ? (
      <StateMessage v={v} wide />
    ) : table ? (
      <StudentTable v={v} items={items} headerIndices={headerIndices} />
    ) : (
      <StudentCards v={v} items={items} headerIndices={headerIndices} />
    );

  return (
    <View testID="students-wide" className="flex-1 bg-slate-50">
      <PageWidth inset={pad} className="flex-1">
        <View
          className="z-40 flex-row flex-wrap items-end gap-x-4 gap-y-3 pb-3 pt-5"
          style={{ paddingHorizontal: pad }}
        >
          <View className="min-w-[280px] flex-1">
            <Text weight="bold" accessibilityRole="header" className="text-[26px] leading-8">
              Students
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
            <SessionButton v={v} />
            {v.readOnly ? null : (
              <>
                <ToolButton
                  icon={FileSpreadsheet}
                  label="Import from Excel"
                  onPress={v.onImport}
                  testID="import-students"
                />
                <ToolButton
                  icon={Plus}
                  label="Add student"
                  primary
                  onPress={v.onAdd}
                  testID="add-student"
                />
              </>
            )}
          </View>
        </View>

        {showTools ? (
          <>
            <View
              className="z-30 flex-row flex-wrap items-center gap-2 pb-2.5"
              style={{ paddingHorizontal: pad }}
            >
              <View className="min-w-[260px] max-w-[380px] flex-1 justify-center">
                <StudentSearch value={v.query} onChange={v.setQuery} onClear={v.clearSearch} />
              </View>
              {laptop ? (
                <InlineFilters filters={v.filters} onChange={v.setFilters} choices={v.choices} />
              ) : (
                <Pressable
                  testID="student-filters"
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
                  testID="student-clear-filters"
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
              accessibilityLabel="Class"
              className="flex-row flex-wrap gap-1.5 pb-2"
              style={{ paddingHorizontal: pad }}
            >
              {v.mine.map((m) => (
                <Chip
                  key={m.key}
                  label={m.label}
                  count={m.count}
                  on={m.on}
                  onPress={m.pick}
                  testID={`mine-${m.key}`}
                />
              ))}
              <Chip
                label="All classes"
                count={v.allCount}
                on={v.cls === null}
                onPress={() => v.pickClass(null)}
                testID="class-all"
              />
              {v.classes.map((c) => (
                <Chip
                  key={c.value}
                  label={c.label}
                  count={c.count}
                  on={!onMine && v.cls === c.value}
                  onPress={() => v.pickClass(c.value)}
                  testID={`class-${c.value}`}
                />
              ))}
            </View>
            {(v.sections.length && !onMine) || v.fourthTool ? (
              <View
                className="flex-row flex-wrap items-center gap-1.5 pb-2"
                style={{ paddingHorizontal: pad }}
              >
                {v.sections.length && !onMine ? (
                  <>
                    <Chip
                      kind="section"
                      label="All sections"
                      on={v.section === null}
                      onPress={() => v.pickSection(null)}
                      testID="section-all"
                    />
                    {v.sections.map((x) => (
                      <Chip
                        key={x.value}
                        kind="section"
                        label={x.value}
                        count={x.count}
                        on={v.section === x.value}
                        onPress={() => v.pickSection(x.value)}
                        testID={`section-${x.value}`}
                      />
                    ))}
                  </>
                ) : null}
                {v.fourthTool ? (
                  <View className="ml-auto">
                    <Chip
                      kind="section"
                      dashed
                      label={`Set 4th subject for ${v.fourthTool}`}
                      on={false}
                      onPress={v.onFourthTool}
                      testID="fourth-tool"
                    />
                  </View>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}

        <View
          className="min-h-0 flex-1 flex-row gap-4 pt-1"
          style={{ paddingHorizontal: pad, paddingBottom: 20 }}
        >
          <View className="min-h-0 min-w-0 flex-1">{body}</View>
          {laptop && v.viewing ? <SidePanel v={v} s={v.viewing} /> : null}
        </View>

        {showBulk ? <BulkBar v={v} /> : null}

        {!laptop ? <StudentDialog v={v} /> : null}
        {!laptop ? (
          <FiltersDialog v={v} open={filtersOpen} onClose={() => setFiltersOpen(false)} />
        ) : null}
      </PageWidth>
    </View>
  );
}

function ToolButton({
  icon,
  label,
  primary,
  onPress,
  testID,
}: {
  icon: typeof Plus;
  label: string;
  primary?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      className={cn(
        'min-h-11 flex-row items-center gap-2 rounded-[12px]',
        primary
          ? 'bg-slate-900 px-4 hover:bg-slate-800'
          : 'border border-slate-300 bg-white px-3.5 hover:bg-slate-50',
      )}
    >
      <Icon icon={icon} size={18} rawColor={primary ? '#ffffff' : '#0f172a'} />
      <Text weight="semibold" className={cn('text-sm', primary && 'text-white')}>
        {label}
      </Text>
    </Pressable>
  );
}

function SessionButton({ v }: { v: StudentsView }) {
  const pop = usePopover();
  return (
    <>
      <Pressable
        ref={pop.ref}
        testID="student-session"
        accessibilityRole="button"
        accessibilityLabel={`Session ${v.year}. Change session`}
        accessibilityState={{ expanded: pop.isOpen }}
        onPress={pop.toggle}
        className="min-h-11 flex-row items-center gap-2 rounded-[12px] border border-slate-300 bg-white pl-3.5 pr-3 hover:bg-slate-50"
      >
        <Text weight="semibold" className="text-sm">
          Session {v.year}
        </Text>
        <Icon icon={ChevronDown} size={16} rawColor="#0f172a" />
      </Pressable>
      <PopoverCard
        pop={pop}
        width={220}
        align="right"
        label="Session"
        testID="student-session-menu"
      >
        {v.years.map((y) => (
          <PopOption
            key={y.year}
            label={`Session ${y.year}`}
            hint={y.hint}
            on={y.year === v.year}
            testID={`session-${y.year}`}
            onPress={() => {
              pop.close();
              v.setYear(y.year);
            }}
          />
        ))}
      </PopoverCard>
    </>
  );
}

function Th({ w, children, right }: { w: string; children?: ReactNode; right?: boolean }) {
  return (
    <View style={{ width: w as `${number}%` }} className={cn('px-3 py-2.5', right && 'items-end')}>
      {typeof children === 'string' ? (
        <Text
          weight="semibold"
          className="text-xs uppercase leading-4 tracking-wider text-slate-500"
        >
          {children}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}

function StudentTable({
  v,
  items,
  headerIndices,
}: {
  v: StudentsView;
  items: ListItem[];
  headerIndices: number[];
}) {
  const sel = v.selection;
  const paging = v.paging.kind === 'paged' ? v.paging : null;
  const memory = useListMemory(
    'list',
    JSON.stringify([v.year, v.query, v.cls, v.section, v.filters, paging?.page]),
  );
  const renderItem = ({ item }: { item: ListItem }) => {
    if (item.kind === 'header')
      return <GroupHeader tone="table" label={item.label} count={item.count} />;
    const s = item.row;
    const on = sel.all || sel.ids.has(s.id);
    const open = v.viewing?.id === s.id;
    const g = groupLine(s, v.subjectName);
    const faded = !s.available;
    return (
      <View
        testID={`student-row-${s.id}`}
        className={cn(
          'min-h-14 flex-row items-center border-b border-slate-100 hover:bg-slate-50',
          open ? 'bg-blue-50' : on ? 'bg-slate-50' : 'bg-white',
        )}
      >
        <View style={{ width: COLS.sel }} className="px-1">
          {v.readOnly ? null : (
            <Pressable
              testID={`select-student-${s.id}`}
              accessibilityRole="checkbox"
              accessibilityLabel={`Select ${s.name}`}
              accessibilityState={{ checked: on }}
              onPress={() => sel.toggle(s.id)}
              className="h-10 w-10 items-center justify-center rounded-[8px]"
            >
              <TickBox on={on} size={20} />
            </Pressable>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${s.name}`}
          onPress={() => v.openStudent(s)}
          style={{ width: COLS.student }}
          className={cn('flex-row items-center gap-3 px-3 py-2', faded && 'opacity-55')}
        >
          <Initial s={s} size="table" />
          <View className="min-w-0 flex-1">
            <View className="flex-row items-center gap-1.5">
              <Text
                weight={open ? 'semibold' : 'medium'}
                numberOfLines={1}
                className="shrink text-[15px] leading-5"
              >
                {s.name}
              </Text>
              <RowTagPill tag={rowTag(s)} />
            </View>
            <Text numberOfLines={1} className="text-[13px] leading-[17px] text-slate-500">
              Father: {s.father_name || '—'}
            </Text>
          </View>
        </Pressable>
        <View style={{ width: COLS.roll }} className="items-end px-3">
          <Text weight="semibold" tabular className="text-sm">
            {s.roll}
          </Text>
        </View>
        <View style={{ width: COLS.place }} className="px-3">
          <Text numberOfLines={1} className="text-sm">
            {shortPlace(s.class, s.section)}
          </Text>
        </View>
        <View style={{ width: COLS.group }} className="px-3">
          <Text numberOfLines={1} className={cn('text-sm', GROUP_TONE[g.tone])}>
            {g.text}
          </Text>
        </View>
        <View style={{ width: COLS.phone }} className="px-3">
          <Text numberOfLines={1} tabular className="text-sm text-slate-600">
            {s.father_phone || '—'}
          </Text>
        </View>
      </View>
    );
  };
  return (
    <>
      <View
        testID="students-table"
        className="min-h-0 flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
      >
        <View className="flex-row border-b border-slate-200 bg-slate-50">
          <Th w={COLS.sel} />
          <Th w={COLS.student}>Student</Th>
          <Th w={COLS.roll} right>
            Roll
          </Th>
          <Th w={COLS.place}>Class</Th>
          <Th w={COLS.group}>Group · 4th subject</Th>
          <Th w={COLS.phone}>Father’s phone</Th>
        </View>
        <FlatList
          {...memory}
          data={items}
          keyExtractor={(i) => i.key}
          renderItem={renderItem}
          stickyHeaderIndices={headerIndices}
          refreshing={v.refreshing}
          onRefresh={v.refresh}
        />
      </View>
      {paging ? (
        <View className="flex-row items-center gap-3 pt-2.5">
          <Text tabular className="flex-1 text-sm text-slate-600">
            {paging.pageText}
          </Text>
          <PageSizeButton limit={paging.limit} setLimit={paging.setLimit} />
          <PageStep
            icon={ChevronLeft}
            label="Previous page"
            disabled={paging.page <= 1 || paging.busy}
            onPress={() => paging.setPage(paging.page - 1)}
          />
          <PageStep
            icon={ChevronRight}
            label="Next page"
            disabled={paging.page >= paging.totalPages || paging.busy}
            onPress={() => paging.setPage(paging.page + 1)}
          />
        </View>
      ) : null}
    </>
  );
}

function PageSizeButton({ limit, setLimit }: { limit: number; setLimit: (n: number) => void }) {
  const pop = usePopover();
  return (
    <>
      <Pressable
        ref={pop.ref}
        testID="page-size"
        accessibilityRole="button"
        accessibilityLabel={`${limit} per page. Change`}
        onPress={pop.toggle}
        className="min-h-10 flex-row items-center gap-1.5 rounded-[10px] border border-slate-300 bg-white px-3 hover:bg-slate-50"
      >
        <Text className="text-sm">{limit} per page</Text>
        <Icon icon={ChevronDown} size={16} rawColor="#0f172a" />
      </Pressable>
      <PopoverCard pop={pop} width={160} above align="right" label="Students per page">
        {[25, 50, 100, 200].map((n) => (
          <PopOption
            key={n}
            label={`${n} per page`}
            on={n === limit}
            onPress={() => {
              pop.close();
              setLimit(n);
            }}
          />
        ))}
      </PopoverCard>
    </>
  );
}

function PageStep({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: typeof ChevronLeft;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'h-10 w-10 items-center justify-center rounded-[10px] border bg-white',
        disabled ? 'border-slate-200' : 'border-slate-300 hover:bg-slate-50',
      )}
    >
      <Icon icon={icon} size={16} rawColor={disabled ? '#cbd5e1' : '#0f172a'} />
    </Pressable>
  );
}

function StudentCards({
  v,
  items,
  headerIndices,
}: {
  v: StudentsView;
  items: ListItem[];
  headerIndices: number[];
}) {
  const memory = useListMemory(
    'list',
    JSON.stringify([v.year, v.query, v.cls, v.section, v.filters]),
  );
  const paging = v.paging.kind === 'infinite' ? v.paging : null;
  const sel = v.selection;
  return (
    <View
      testID="students-cards"
      className="min-h-0 flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
    >
      <FlatList
        {...memory}
        data={items}
        keyExtractor={(i) => i.key}
        stickyHeaderIndices={headerIndices}
        refreshing={v.refreshing}
        onRefresh={v.refresh}
        onEndReached={() => paging?.hasMore && !paging.loadingMore && paging.loadMore()}
        onEndReachedThreshold={0.5}
        renderItem={({ item }) =>
          item.kind === 'header' ? (
            <GroupHeader label={item.label} count={item.count} />
          ) : (
            <CardStudentRow
              s={item.row}
              testID={`student-row-${item.row.id}`}
              group={groupLine(item.row, v.subjectName)}
              open={v.viewing?.id === item.row.id}
              selected={sel.all || sel.ids.has(item.row.id)}
              onPress={() =>
                sel.count > 0 && !v.readOnly ? sel.toggle(item.row.id) : v.openStudent(item.row)
              }
              onLongPress={v.readOnly ? undefined : () => sel.toggle(item.row.id)}
            />
          )
        }
        ListFooterComponent={
          <Text className="px-4 py-3.5 text-center text-[13px] text-slate-500">
            {paging?.loadingMore
              ? 'Loading more…'
              : paging?.hasMore
                ? `${paging.pageText}. More load as you scroll.`
                : (paging?.pageText ?? '')}
          </Text>
        }
      />
    </View>
  );
}

/** Header, tabs, the scrolling facts or attendance, and Edit details with More (admins). */
function DetailsCard({ v, s, onClose }: { v: StudentsView; s: StudentRow; onClose: () => void }) {
  const pop = usePopover();
  return (
    <>
      <View className="gap-3.5 px-4 pb-3 pt-4">
        <DetailsHeader s={s} onClose={onClose} />
        <DetailTabs value={v.tab} onChange={v.setTab} />
      </View>
      <ScrollView className="min-h-0 flex-1" contentContainerClassName="px-4 pb-3">
        {v.tab === 'profile' ? (
          <FactsList
            wide
            s={s}
            subjectName={v.subjectName}
            fourthEditor={v.readOnly ? undefined : v.fourthEditor(s)}
          />
        ) : (
          <AttendanceTab key={s.id} studentId={s.id} year={v.year} />
        )}
      </ScrollView>
      {v.readOnly ? null : (
        <View className="flex-row gap-2 border-t border-slate-200 px-4 pb-4 pt-3">
          <Pressable
            ref={pop.ref}
            testID="student-more"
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
            testID="student-edit"
            accessibilityRole="button"
            onPress={() => v.onEdit(s)}
            className="min-h-12 flex-1 items-center justify-center rounded-[12px] bg-slate-900 hover:bg-slate-800"
          >
            <Text weight="semibold" className="text-[15px] text-white">
              Edit details
            </Text>
          </Pressable>
          <PopoverCard
            pop={pop}
            width={300}
            above
            role="menu"
            label={`Actions for ${s.name}`}
            testID="student-actions"
          >
            {studentActions(s).map((a) => (
              <ActionRow
                key={a.id}
                a={a}
                tile={false}
                disabled={v.actionBusy}
                onPress={() => {
                  pop.close();
                  v.onAction(a.id, s);
                }}
              />
            ))}
          </PopoverCard>
        </View>
      )}
    </>
  );
}

function SidePanel({ v, s }: { v: StudentsView; s: StudentRow }) {
  return (
    <View
      testID="student-details"
      accessibilityLabel={s.name}
      className="min-h-0 w-[400px] shrink-0 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
    >
      <DetailsCard v={v} s={s} onClose={v.closeStudent} />
    </View>
  );
}

function StudentDialog({ v }: { v: StudentsView }) {
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const s = v.viewing;
  const portrait = win.width < 1024;
  const height = Math.min(portrait ? 760 : 700, win.height - insets.top - insets.bottom - 48);
  return (
    <AnimatedModal
      visible={s !== null}
      onRequestClose={v.closeStudent}
      variant="center"
      scrimOpacity={0.45}
    >
      <View className="flex-1 items-center justify-center">
        <Pressable
          accessibilityLabel="Close"
          className="absolute inset-0"
          onPress={v.closeStudent}
        />
        {s ? (
          <View
            testID="student-details"
            accessibilityViewIsModal
            className="w-[560px] max-w-[94%] overflow-hidden rounded-[20px] bg-white"
            style={{ height, boxShadow: '0 24px 48px -16px rgba(15, 23, 42, 0.45)' }}
          >
            <DetailsCard v={v} s={s} onClose={v.closeStudent} />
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
  v: StudentsView;
  open: boolean;
  onClose: () => void;
}) {
  const win = useWindowDimensions();
  return (
    <AnimatedModal visible={open} onRequestClose={onClose} variant="center" scrimOpacity={0.45}>
      <View className="flex-1 items-center justify-center">
        <Pressable accessibilityLabel="Close" className="absolute inset-0" onPress={onClose} />
        <View
          testID="students-filter-dialog"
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
            <FilterBody
              sortAsChips
              filters={v.filters}
              onChange={v.setFilters}
              choices={v.choices}
            />
          </ScrollView>
          <Pressable
            testID="filters-show"
            accessibilityRole="button"
            onPress={onClose}
            className="mt-[18px] min-h-[52px] items-center justify-center rounded-[12px] bg-slate-900"
          >
            <Text weight="semibold" className="text-[15px] text-white">
              {v.matching == null
                ? 'Show students'
                : `Show ${v.matching.toLocaleString('en-US')} ${v.matching === 1 ? 'student' : 'students'}`}
            </Text>
          </Pressable>
        </View>
      </View>
    </AnimatedModal>
  );
}

function BulkBar({ v }: { v: StudentsView }) {
  const sel = v.selection;
  return (
    <View pointerEvents="box-none" className="absolute bottom-5 left-0 right-0 z-40 items-center">
      <View
        testID="students-bulk-bar"
        accessibilityRole="toolbar"
        accessibilityLabel="Selected students"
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
        {!sel.all && sel.total > sel.count ? (
          <Pressable
            testID="select-all-matching"
            accessibilityRole="button"
            onPress={sel.selectAll}
            className="min-h-10 justify-center rounded-[10px] px-3"
          >
            <Text weight="semibold" className="text-sm text-slate-300 underline">
              Select all {sel.total.toLocaleString('en-US')}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          testID="bulk-rotate"
          accessibilityRole="button"
          disabled={sel.busy}
          onPress={sel.onPasswords}
          className="min-h-10 justify-center rounded-[10px] bg-slate-800 px-3.5"
        >
          <Text weight="semibold" className="text-sm text-white">
            New passwords
          </Text>
        </Pressable>
        <Pressable
          testID="bulk-delete"
          accessibilityRole="button"
          disabled={sel.busy}
          onPress={sel.onDelete}
          className="min-h-10 justify-center rounded-[10px] bg-slate-800 px-3.5"
        >
          <Text weight="semibold" className="text-sm" style={{ color: '#ffc9c9' }}>
            Delete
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
