/**
 * Phone student list (mockup "Student list", phone): search with the filter button, class and
 * section chips that scroll sideways, the count bar with the session, the rows with sticky class
 * headings, the Add student button, select mode, and the sheets (student, actions, more, session,
 * filters).
 */
import { useMemo, useState } from 'react';
import { useListMemory } from '@/navigation/page-memory';
import { FlatList, Pressable, View } from 'react-native';
import { ScrollView } from '@/components/ui/ScrollView';
import { Icon } from '@/components/ui/Icon';
import {
  ChevronDown,
  FileSpreadsheet,
  Layers,
  Plus,
  SlidersHorizontal,
  SquareCheck,
  XIcon,
} from '@/components/ui/icons';
import { RadioRows } from '@/components/ui/RadioRows';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { StudentSearch } from './SearchBox';
import { FilterBody } from './FilterControls';
import { ListSheet, SheetButton } from './ListSheet';
import { RowSkeletons, StateMessage } from './ListStates';
import { listItems, NO_FILTERS, type ListFilters, type ListItem } from './model';
import { Chip, CountBadge, GroupHeader, PhoneStudentRow } from './parts';
import {
  ActionRow,
  AttendanceTab,
  CallButtons,
  DetailsHeader,
  DetailTabs,
  FactsList,
  studentActions,
} from './StudentDetails';
import type { StudentsView } from './view';

type SheetName = 'more' | 'session' | 'filters' | 'actions' | null;

export function PhoneStudents({ v }: { v: StudentsView }) {
  const memory = useListMemory(
    'list',
    JSON.stringify([v.year, v.query, v.cls, v.section, v.filters]),
  );
  const [sheet, setSheet] = useState<SheetName>(null);
  const [selecting, setSelecting] = useState(false);
  const [draft, setDraft] = useState<ListFilters>(NO_FILTERS);
  const { items, headerIndices } = useMemo(
    () => listItems(v.rows, v.grouped, v.groupCounts),
    [v.rows, v.grouped, v.groupCounts],
  );
  const sel = v.selection;
  const stopSelecting = () => {
    setSelecting(false);
    sel.clear();
  };
  const openFilters = () => {
    setDraft(v.filters);
    setSheet('filters');
  };
  const applyDraft = (f: ListFilters) => {
    setDraft(f);
    v.setFilters(f);
  };
  // On an own class its chip says class and section, so the section row stays away.
  const onMine = v.mine.some((m) => m.on);
  const s = v.viewing;
  const paging = v.paging.kind === 'infinite' ? v.paging : null;

  const renderItem = ({ item }: { item: ListItem }) =>
    item.kind === 'header' ? (
      <GroupHeader label={item.label} count={item.count} />
    ) : (
      <PhoneStudentRow
        s={item.row}
        testID={`student-row-${item.row.id}`}
        grouped={v.grouped}
        selecting={selecting}
        selected={sel.all || sel.ids.has(item.row.id)}
        onPress={() => (selecting ? sel.toggle(item.row.id) : v.openStudent(item.row))}
        onLongPress={
          v.readOnly || selecting
            ? undefined
            : () => {
                setSelecting(true);
                sel.toggle(item.row.id);
              }
        }
      />
    );

  return (
    <View testID="students-phone" className="flex-1 bg-white">
      {v.readOnly ? null : (
        <NavbarSlot
          more={{
            label: 'More student actions',
            onPress: () => setSheet('more'),
            testID: 'students-more',
          }}
        />
      )}
      {selecting ? (
        <View className="h-14 flex-row items-center gap-1 border-b border-slate-200 bg-slate-100 pl-1.5 pr-2">
          <Pressable
            testID="select-stop"
            accessibilityRole="button"
            accessibilityLabel="Stop selecting"
            onPress={stopSelecting}
            className="h-11 w-11 items-center justify-center rounded-[10px]"
          >
            <Icon icon={XIcon} size={22} rawColor="#0f172a" />
          </Pressable>
          <Text
            weight="semibold"
            accessibilityLiveRegion="polite"
            className="flex-1 text-[17px] leading-[22px]"
          >
            {sel.count ? `${sel.count.toLocaleString('en-US')} selected` : 'Select students'}
          </Text>
          <Pressable
            testID="select-all"
            accessibilityRole="button"
            onPress={sel.all ? sel.clear : sel.selectAll}
            className="min-h-11 justify-center rounded-[10px] px-3"
          >
            <Text weight="semibold" className="text-[15px]">
              {sel.all ? 'Select none' : `Select all ${sel.total.toLocaleString('en-US')}`}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View className="flex-row items-center gap-2 px-3 pb-1.5 pt-2.5">
        <View className="min-w-0 flex-1 justify-center">
          <StudentSearch value={v.query} onChange={v.setQuery} onClear={v.clearSearch} filled />
        </View>
        <Pressable
          testID="student-filters"
          accessibilityRole="button"
          accessibilityLabel={v.nFilters ? `Filter and sort, ${v.nFilters} on` : 'Filter and sort'}
          onPress={openFilters}
          className={cn(
            'h-11 w-11 items-center justify-center rounded-[12px] border',
            v.nFilters ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
          )}
        >
          <Icon icon={SlidersHorizontal} size={20} rawColor={v.nFilters ? '#ffffff' : '#0f172a'} />
          <CountBadge n={v.nFilters} floating />
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="max-h-[52px] grow-0"
        contentContainerClassName="gap-1.5 px-3 py-1.5"
        accessibilityLabel="Class"
      >
        {v.mine.map((m) => (
          <Chip key={m.key} label={m.label} on={m.on} onPress={m.pick} testID={`mine-${m.key}`} />
        ))}
        <Chip
          label="All classes"
          on={v.cls === null}
          onPress={() => v.pickClass(null)}
          testID="class-all"
        />
        {v.classes.map((c) => (
          <Chip
            key={c.value}
            label={c.label}
            on={!onMine && v.cls === c.value}
            onPress={() => v.pickClass(c.value)}
            testID={`class-${c.value}`}
          />
        ))}
      </ScrollView>
      {v.sections.length && !onMine ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="max-h-[46px] grow-0"
          contentContainerClassName="gap-1.5 px-3 pb-1.5"
          accessibilityLabel="Section"
        >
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
              on={v.section === x.value}
              onPress={() => v.pickSection(x.value)}
              testID={`section-${x.value}`}
            />
          ))}
        </ScrollView>
      ) : null}

      <View className="min-h-10 flex-row items-center gap-2 border-b border-slate-200 pl-4 pr-2">
        <Text
          numberOfLines={1}
          accessibilityLiveRegion="polite"
          className="flex-1 text-[13px] leading-[18px] text-slate-600"
        >
          {v.line ? (
            <>
              <Text weight="semibold" className="text-[13px] text-slate-900">
                {v.line.strong}
              </Text>
              {v.line.rest}
            </>
          ) : (
            ' '
          )}
        </Text>
        <Pressable
          testID="student-session"
          accessibilityRole="button"
          accessibilityLabel={`Session ${v.year}. Change session`}
          onPress={() => setSheet('session')}
          className="min-h-10 flex-row items-center gap-1 rounded-[10px] px-2"
        >
          <Text weight="semibold" className="text-[13px]">
            Session {v.year}
          </Text>
          <Icon icon={ChevronDown} size={16} rawColor="#0f172a" />
        </Pressable>
      </View>

      <View className="flex-1">
        {v.state === 'loading' ? (
          <RowSkeletons />
        ) : v.state !== 'list' ? (
          <ScrollView contentContainerClassName="grow">
            <StateMessage v={v} />
          </ScrollView>
        ) : (
          <FlatList
            {...memory}
            testID="students-list"
            data={items}
            keyExtractor={(i) => i.key}
            renderItem={renderItem}
            stickyHeaderIndices={headerIndices}
            onEndReached={() => paging?.hasMore && !paging.loadingMore && paging.loadMore()}
            onEndReachedThreshold={0.5}
            refreshing={v.refreshing}
            onRefresh={v.refresh}
            ListFooterComponent={
              <Text
                className="px-4 pt-3.5 text-center text-[13px] text-slate-500"
                style={{ paddingBottom: selecting ? 24 : 96 }}
              >
                {paging?.loadingMore ? 'Loading more…' : (paging?.foot ?? '')}
              </Text>
            }
          />
        )}
      </View>

      {v.readOnly || selecting ? null : (
        <Pressable
          testID="add-student"
          accessibilityRole="button"
          onPress={v.onAdd}
          className="absolute bottom-4 right-4 min-h-[52px] flex-row items-center gap-2 rounded-[16px] bg-slate-900 px-[18px] active:opacity-90"
          style={{ boxShadow: '0 10px 24px -8px rgba(15, 23, 42, 0.55)' }}
        >
          <Icon icon={Plus} size={20} rawColor="#ffffff" />
          <Text weight="semibold" className="text-[15px] text-white">
            Add student
          </Text>
        </Pressable>
      )}

      {selecting ? (
        <View className="flex-row gap-2 border-t border-slate-200 bg-white px-4 py-3">
          <BarButton
            label="New passwords"
            disabled={!sel.count || sel.busy}
            onPress={sel.onPasswords}
            testID="bulk-rotate"
          />
          <BarButton
            label="Delete"
            danger
            disabled={!sel.count || sel.busy}
            onPress={sel.onDelete}
            testID="bulk-delete"
          />
        </View>
      ) : null}

      {/* Student */}
      <ListSheet
        testID="student-details"
        open={s !== null && sheet !== 'actions'}
        onClose={v.closeStudent}
        header={
          s ? (
            <>
              <DetailsHeader s={s} />
              <CallButtons s={s} />
              <DetailTabs value={v.tab} onChange={v.setTab} />
            </>
          ) : null
        }
        footer={
          s ? (
            v.readOnly ? (
              <SheetButton grow label="Close" onPress={v.closeStudent} />
            ) : (
              <>
                <SheetButton
                  label="More"
                  onPress={() => setSheet('actions')}
                  testID="student-more"
                />
                <SheetButton
                  grow
                  primary
                  label="Edit details"
                  onPress={() => v.onEdit(s)}
                  testID="student-edit"
                />
              </>
            )
          ) : null
        }
      >
        {s ? (
          v.tab === 'profile' ? (
            <FactsList
              s={s}
              subjectName={v.subjectName}
              fourthEditor={v.readOnly ? undefined : v.fourthEditor(s)}
            />
          ) : (
            <AttendanceTab key={s.id} studentId={s.id} year={v.year} />
          )
        ) : null}
      </ListSheet>

      {/* Student actions */}
      <ListSheet
        testID="student-actions"
        open={sheet === 'actions' && s !== null}
        onClose={() => setSheet(null)}
        title={s?.name ?? ''}
        footer={<SheetButton grow label="Back" onPress={() => setSheet(null)} />}
      >
        {s
          ? studentActions(s).map((a) => (
              <ActionRow
                key={a.id}
                a={a}
                disabled={v.actionBusy}
                onPress={() => {
                  setSheet(null);
                  v.onAction(a.id, s);
                }}
              />
            ))
          : null}
      </ListSheet>

      {/* More */}
      <ListSheet
        testID="students-more-sheet"
        open={sheet === 'more'}
        onClose={() => setSheet(null)}
        title="Students"
      >
        {[
          {
            id: 'select',
            label: 'Select students',
            hint: 'Make new passwords or delete several at once',
            icon: SquareCheck,
            press: () => setSelecting(true),
          },
          {
            id: 'import',
            label: 'Import from Excel',
            hint: 'Add a whole class from a spreadsheet',
            icon: FileSpreadsheet,
            press: v.onImport,
          },
          {
            id: 'fourth',
            label: 'Set 4th subject for a class',
            hint: 'One subject for everyone in Nine or Ten',
            icon: Layers,
            press: v.onBulkFourth,
          },
        ].map((m) => (
          <ActionRow
            key={m.id}
            a={{ id: 'certificate', label: m.label, hint: m.hint, icon: m.icon }}
            testID={`students-more-${m.id}`}
            onPress={() => {
              setSheet(null);
              m.press();
            }}
          />
        ))}
      </ListSheet>

      {/* Session */}
      <ListSheet
        testID="students-session-sheet"
        open={sheet === 'session'}
        onClose={() => setSheet(null)}
        title="Session"
        subtitle="Students are listed by the year they study in."
      >
        <RadioRows<string>
          accessibilityLabel="Session"
          options={v.years.map((y) => ({
            value: String(y.year),
            label: `Session ${y.year}`,
            description: y.hint || undefined,
            testID: `session-${y.year}`,
          }))}
          value={String(v.year)}
          onChange={(y) => {
            setSheet(null);
            v.setYear(Number(y));
          }}
        />
      </ListSheet>

      {/* Filters */}
      <ListSheet
        testID="students-filter-sheet"
        open={sheet === 'filters'}
        onClose={() => setSheet(null)}
        title="Filter and sort"
        headerRight={
          <Pressable
            testID="filters-clear"
            accessibilityRole="button"
            disabled={!v.nFilters}
            onPress={() => applyDraft(NO_FILTERS)}
            className="min-h-11 justify-center px-1.5"
          >
            <Text
              weight="semibold"
              className={cn('text-[15px]', v.nFilters ? 'text-slate-900' : 'text-slate-400')}
            >
              Clear all
            </Text>
          </Pressable>
        }
        footer={
          <SheetButton
            grow
            primary
            testID="filters-show"
            label={
              v.matching == null
                ? 'Show students'
                : `Show ${v.matching.toLocaleString('en-US')} ${v.matching === 1 ? 'student' : 'students'}`
            }
            onPress={() => setSheet(null)}
          />
        }
      >
        <FilterBody filters={draft} onChange={applyDraft} choices={v.choices} />
      </ListSheet>
    </View>
  );
}

function BarButton({
  label,
  onPress,
  danger,
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'min-h-12 flex-1 items-center justify-center rounded-[12px] border bg-white active:opacity-80',
        danger ? 'border-[#ffc9c9]' : 'border-slate-300',
        disabled && 'opacity-50',
      )}
    >
      <Text
        weight="semibold"
        className="text-[15px]"
        style={{ color: danger ? '#c10007' : '#0f172a' }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
