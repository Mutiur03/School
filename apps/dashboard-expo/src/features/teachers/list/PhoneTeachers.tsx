/**
 * Phone teacher list (mockup "Teachers", phone): search with the filter button, the show chips
 * that scroll sideways, the count line, the amber "no signature" card, rows with sticky
 * designation headings, the Add teacher button, select mode with the New passwords bar, and the
 * sheets (teacher, actions, more, filters).
 */
import { useMemo, useState } from 'react';
import { useListMemory } from '@/navigation/page-memory';
import { FlatList, Pressable, View } from 'react-native';
import { ScrollView } from '@/components/ui/ScrollView';
import { Icon } from '@/components/ui/Icon';
import {
  FileSpreadsheet,
  KeyRound,
  Plus,
  School,
  SlidersHorizontal,
  SquareCheck,
  XIcon,
} from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { ListSheet, SheetButton } from '@/features/students/list/ListSheet';
import { Chip, CountBadge, GroupHeader } from '@/features/students/list/parts';
import { StudentSearch } from '@/features/students/list/SearchBox';
import { ActionRow } from '@/features/students/list/StudentDetails';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import {
  NO_TEACHER_FILTERS,
  SHOW_CHIPS,
  attentionText,
  teacherFilterCount,
  teacherListItems,
  teachersText,
  type TeacherFilters,
  type TeacherListItem,
} from '../model';
import { TeacherFilterBody } from './FilterControls';
import { TeacherSkeletons, TeacherStateMessage } from './ListStates';
import { AttentionCard, PhoneTeacherRow } from './parts';
import {
  ContactButtons,
  SignatureBlock,
  TeacherFacts,
  TeacherHeader,
  teacherActions,
} from './TeacherDetails';
import type { TeachersView } from './view';

type SheetName = 'more' | 'filters' | 'actions' | null;

export function PhoneTeachers({ v }: { v: TeachersView }) {
  const memory = useListMemory('list', JSON.stringify([v.query, v.show, v.filters]));
  const [sheet, setSheet] = useState<SheetName>(null);
  const [selecting, setSelecting] = useState(false);
  const [draft, setDraft] = useState<TeacherFilters>(NO_TEACHER_FILTERS);
  const { items, headerIndices } = useMemo(
    () => teacherListItems(v.list, v.grouped),
    [v.list, v.grouped],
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
  const applyDraft = (f: TeacherFilters) => {
    setDraft(f);
    v.setFilters(f);
  };
  const i = v.viewing;
  const draftCount = teacherFilterCount(draft);
  const matching = v.list.length;

  const renderItem = ({ item }: { item: TeacherListItem }) =>
    item.kind === 'header' ? (
      <GroupHeader label={item.label} count={item.count} />
    ) : (
      <PhoneTeacherRow
        i={item.item}
        grouped={v.grouped}
        selecting={selecting}
        selected={sel.ids.has(item.item.t.id)}
        onPress={() => (selecting ? sel.toggle(item.item.t.id) : v.openTeacher(item.item))}
        onLongPress={
          selecting
            ? undefined
            : () => {
                setSelecting(true);
                sel.toggle(item.item.t.id);
              }
        }
      />
    );

  const attention =
    v.attention.visible && !selecting ? (
      <AttentionCard text={attentionText(v.attention.count)} onShow={() => v.setShow('nosig')} />
    ) : null;

  return (
    <View testID="teachers-phone" className="flex-1 bg-white">
      <NavbarSlot
        more={{
          label: 'More teacher actions',
          onPress: () => setSheet('more'),
          testID: 'teachers-more',
        }}
      />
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
            {sel.count ? `${sel.count.toLocaleString('en-US')} selected` : 'Select teachers'}
          </Text>
          <Pressable
            testID="select-all"
            accessibilityRole="button"
            onPress={sel.allOn ? sel.clear : sel.selectAll}
            className="min-h-11 justify-center rounded-[10px] px-3"
          >
            <Text weight="semibold" className="text-[15px]">
              {sel.allOn ? 'Select none' : `Select all ${sel.total.toLocaleString('en-US')}`}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {v.state === 'empty' ? null : (
        <>
          <View className="flex-row items-center gap-2 px-3 pb-1.5 pt-2.5">
            <View className="min-w-0 flex-1 justify-center">
              <StudentSearch
                value={v.query}
                onChange={v.setQuery}
                onClear={v.clearSearch}
                filled
                placeholder="Name, phone or email"
                label="Search teachers"
                testID="teacher-search"
              />
            </View>
            <Pressable
              testID="teacher-filters"
              accessibilityRole="button"
              accessibilityLabel={
                v.nFilters ? `Filter and sort, ${v.nFilters} on` : 'Filter and sort'
              }
              onPress={openFilters}
              className={cn(
                'h-11 w-11 items-center justify-center rounded-[12px] border bg-white',
                v.nFilters ? 'border-slate-900' : 'border-slate-300',
              )}
            >
              <Icon icon={SlidersHorizontal} size={20} rawColor="#0f172a" />
              <CountBadge n={v.nFilters} floating />
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="max-h-[52px] grow-0"
            contentContainerClassName="gap-1.5 px-3 py-1.5"
            accessibilityLabel="Show"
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
          </ScrollView>

          <View className="min-h-10 flex-row items-center border-b border-slate-200 px-4">
            <Text
              numberOfLines={1}
              accessibilityLiveRegion="polite"
              className="flex-1 text-[13px] leading-[18px] text-slate-600"
            >
              {v.state === 'list' || v.state === 'nomatch' ? (
                <>
                  <Text weight="semibold" className="text-[13px] text-slate-900">
                    {v.line.strong}
                  </Text>
                  {v.line.rest}
                </>
              ) : (
                <Text weight="semibold" className="text-[13px] text-slate-900">
                  Teachers
                </Text>
              )}
            </Text>
          </View>
        </>
      )}

      <View className="flex-1">
        {v.state === 'loading' ? (
          <TeacherSkeletons />
        ) : v.state !== 'list' ? (
          <ScrollView contentContainerClassName="grow">
            <TeacherStateMessage v={v} />
          </ScrollView>
        ) : (
          <FlatList
            {...memory}
            testID="teachers-list"
            data={items}
            keyExtractor={(x) => x.key}
            renderItem={renderItem}
            stickyHeaderIndices={headerIndices}
            ListHeaderComponent={attention}
            refreshing={v.refreshing}
            onRefresh={v.refresh}
            ListFooterComponent={
              <Text
                className="px-4 pt-3.5 text-center text-[13px] text-slate-500"
                style={{ paddingBottom: selecting ? 24 : 96 }}
              >
                {v.foot}
              </Text>
            }
          />
        )}
      </View>

      {selecting || (v.state !== 'list' && v.state !== 'nomatch') ? null : (
        <Pressable
          testID="add-teacher"
          accessibilityRole="button"
          onPress={v.onAdd}
          className="absolute bottom-4 right-4 min-h-[52px] flex-row items-center gap-2 rounded-[16px] bg-slate-900 px-[18px] active:opacity-90"
          style={{ boxShadow: '0 10px 24px -8px rgba(15, 23, 42, 0.55)' }}
        >
          <Icon icon={Plus} size={20} rawColor="#ffffff" />
          <Text weight="semibold" className="text-[15px] text-white">
            Add teacher
          </Text>
        </Pressable>
      )}

      {selecting ? (
        <View
          className="gap-2 border-t border-slate-200 bg-white px-3 pb-4 pt-2.5"
          style={{ boxShadow: '0 -8px 20px -12px rgba(15, 23, 42, 0.25)' }}
        >
          <Pressable
            testID="bulk-rotate"
            accessibilityRole="button"
            accessibilityState={{ disabled: !sel.count || sel.busy }}
            disabled={!sel.count || sel.busy}
            onPress={sel.onPasswords}
            className={cn(
              'min-h-12 flex-row items-center justify-center gap-2 rounded-[12px] bg-slate-900 active:opacity-90',
              (!sel.count || sel.busy) && 'opacity-45',
            )}
          >
            <Icon icon={KeyRound} size={18} rawColor="#ffffff" />
            <Text weight="semibold" className="text-[15px] text-white">
              {sel.count
                ? `New passwords for ${sel.count.toLocaleString('en-US')}`
                : 'New passwords'}
            </Text>
          </Pressable>
          <Text className="text-center text-xs leading-4 text-slate-500">
            Old passwords stop working. You get the new ones in one Excel sheet.
          </Text>
        </View>
      ) : null}

      {/* Teacher */}
      <ListSheet
        testID="teacher-details"
        open={i !== null && sheet !== 'actions'}
        onClose={v.closeTeacher}
        header={
          i ? (
            <View className="gap-3.5">
              <TeacherHeader i={i} />
              <ContactButtons i={i} />
            </View>
          ) : null
        }
        footer={
          i ? (
            <>
              <SheetButton label="More" onPress={() => setSheet('actions')} testID="teacher-more" />
              <SheetButton
                grow
                primary
                label="Edit details"
                onPress={() => v.onEdit(i)}
                testID="teacher-edit"
              />
            </>
          ) : null
        }
      >
        {i ? (
          <View className="gap-5">
            <TeacherFacts i={i} year={v.year} />
            <SignatureBlock i={i} onAdd={() => v.onEdit(i)} />
          </View>
        ) : null}
      </ListSheet>

      {/* Teacher actions */}
      <ListSheet
        testID="teacher-actions"
        open={sheet === 'actions' && i !== null}
        onClose={() => setSheet(null)}
        title={i?.t.name ?? ''}
        footer={<SheetButton grow label="Back" onPress={() => setSheet(null)} />}
      >
        {i
          ? teacherActions(i, v.year).map((a) => (
              <ActionRow
                key={a.id}
                a={a}
                testID={`teacher-action-${a.id}`}
                onPress={() => {
                  setSheet(null);
                  v.onAction(a.id, i);
                }}
              />
            ))
          : null}
      </ListSheet>

      {/* More */}
      <ListSheet
        testID="teachers-more-sheet"
        open={sheet === 'more'}
        onClose={() => setSheet(null)}
        title="Teachers"
      >
        {[
          {
            id: 'select',
            label: 'Select teachers',
            hint: 'To make new passwords for several',
            icon: SquareCheck,
            press: () => setSelecting(true),
          },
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
        ].map((m) => (
          <ActionRow
            key={m.id}
            a={m}
            testID={`teachers-more-${m.id}`}
            onPress={() => {
              setSheet(null);
              m.press();
            }}
          />
        ))}
      </ListSheet>

      {/* Filters */}
      <ListSheet
        testID="teachers-filter-sheet"
        open={sheet === 'filters'}
        onClose={() => setSheet(null)}
        title="Filter and sort"
        headerRight={
          <Pressable
            testID="filters-clear"
            accessibilityRole="button"
            disabled={!draftCount}
            onPress={() => applyDraft(NO_TEACHER_FILTERS)}
            className="min-h-11 justify-center px-1.5"
          >
            <Text
              weight="semibold"
              className={cn('text-[15px]', draftCount ? 'text-slate-900' : 'text-slate-400')}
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
            label={`Show ${teachersText(matching)}`}
            onPress={() => setSheet(null)}
          />
        }
      >
        <TeacherFilterBody filters={draft} onChange={applyDraft} designations={v.designations} />
      </ListSheet>
    </View>
  );
}
