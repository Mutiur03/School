/**
 * Phone subjects (mockup "Subjects", phone): the year line and year chips under the navbar (⋯
 * holds Import and the Excel template), class chips with counts, the class heading with group
 * chips, subject cards with papers nested under their subject, and an Add subject button. A
 * subject opens in a sheet with Delete, Add paper and Edit.
 */
import { useState } from 'react';
import { useScrollMemory } from '@/navigation/page-memory';
import { Pressable, RefreshControl, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Plus } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { ListSheet, SheetButton } from '@/features/students/list/ListSheet';
import { ActionRow } from '@/features/students/list/StudentDetails';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { usePullRefresh } from '@/hooks/usePullRefresh';
import {
  ClassChips,
  ClassHeading,
  EmptyClass,
  EmptyYear,
  LoadError,
  MENU_ITEMS,
  NoMatch,
  SubjectCard,
  SubjectFacts,
  SubjectSkeletons,
  SubjectTitle,
  runMenu,
} from './parts';
import type { SubjectsView } from './view';

export function PhoneSubjects({ v }: { v: SubjectsView }) {
  const memory = useScrollMemory('list', `${v.year} ${v.cls}`);
  const pull = usePullRefresh();
  const [menu, setMenu] = useState(false);
  const s = v.viewing;
  return (
    <View testID="subjects-phone" className="flex-1 bg-slate-50">
      <NavbarSlot
        more={{
          label: 'More subject actions',
          onPress: () => setMenu(true),
          testID: 'subjects-more',
        }}
      />
      <View className="border-b border-slate-200 bg-white pt-2">
        <Text
          tabular
          accessibilityLiveRegion="polite"
          className="px-4 text-xs leading-4 text-slate-500"
        >
          {v.subtitle}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="max-h-[52px] grow-0"
          contentContainerClassName="items-center gap-1.5 px-4 py-2"
          accessibilityLabel="Session"
        >
          <Text className="mr-0.5 text-[13px] text-slate-500">Session</Text>
          {v.years.map((y) => {
            const on = y === v.year;
            return (
              <Pressable
                key={y}
                testID={`subject-year-${y}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => v.setYear(y)}
                className={cn(
                  'min-h-9 shrink-0 justify-center rounded-[10px] border px-3',
                  on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
                )}
              >
                <Text
                  tabular
                  weight="semibold"
                  className={cn('text-sm', on ? 'text-white' : 'text-slate-900')}
                >
                  {y}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {v.state === 'list' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="max-h-[56px] grow-0"
          contentContainerClassName="gap-1.5 px-3 py-2"
        >
          <ClassChips v={v} />
        </ScrollView>
      ) : null}

      <ScrollView
        {...memory}
        refreshControl={<RefreshControl {...pull} />}
        className="flex-1"
        contentContainerClassName="gap-3 px-3 pb-[88px] pt-2"
      >
        {v.state === 'loading' ? (
          <SubjectSkeletons />
        ) : v.state === 'error' ? (
          <LoadError v={v} />
        ) : v.state === 'emptyYear' ? (
          <EmptyYear v={v} />
        ) : (
          <>
            <ClassHeading v={v} />
            {!v.hasSubjects ? (
              <EmptyClass v={v} />
            ) : v.tree.length ? (
              <View className="gap-2.5">
                {v.tree.map((n) => (
                  <SubjectCard key={n.s.id} n={n} onOpen={v.openSubject} />
                ))}
              </View>
            ) : (
              <NoMatch v={v} />
            )}
          </>
        )}
      </ScrollView>

      {v.state === 'list' && v.hasSubjects ? (
        <Pressable
          testID="add-subject"
          accessibilityRole="button"
          onPress={v.onAdd}
          className="absolute bottom-4 right-4 min-h-[52px] flex-row items-center gap-2 rounded-[16px] bg-slate-900 px-[18px] active:opacity-90"
          style={{ boxShadow: '0 10px 24px -8px rgba(15, 23, 42, 0.55)' }}
        >
          <Icon icon={Plus} size={20} rawColor="#ffffff" />
          <Text weight="semibold" className="text-[15px] text-white">
            Add subject
          </Text>
        </Pressable>
      ) : null}

      <ListSheet
        testID="subject-details"
        open={s !== null}
        onClose={v.closeSubject}
        header={s ? <SubjectTitle s={s} v={v} /> : null}
        footer={
          s ? (
            <>
              <SheetButton
                danger
                label="Delete"
                onPress={() => v.onDelete(s)}
                testID="subject-delete"
              />
              {s.subject_type === 'main' ? (
                <SheetButton
                  label="Add paper"
                  onPress={() => v.onAddPaper(s)}
                  testID="subject-add-paper"
                />
              ) : null}
              <SheetButton
                grow
                primary
                label="Edit"
                onPress={() => v.onEdit(s)}
                testID="subject-edit"
              />
            </>
          ) : null
        }
      >
        {s ? <SubjectFacts s={s} v={v} /> : null}
      </ListSheet>

      <ListSheet
        testID="subjects-more-sheet"
        open={menu}
        onClose={() => setMenu(false)}
        title="Subjects"
      >
        {MENU_ITEMS.map((m) => (
          <ActionRow
            key={m.id}
            a={m}
            testID={`subjects-more-${m.id}`}
            onPress={() => {
              setMenu(false);
              runMenu(v, m.id);
            }}
          />
        ))}
      </ListSheet>
    </View>
  );
}
