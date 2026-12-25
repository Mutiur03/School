/**
 * Tablet and laptop subjects (mockup "Subjects", wide): title with the year line, the years as a
 * segmented control, the Excel menu and Add subject. From 1024px a Classes column sits beside the
 * class's table (a row opens the edit form). Tablet portrait (768 to 1023px) keeps the phone's
 * class chips and cards, and a subject opens in a dialog.
 */
import { Pressable, View } from 'react-native';
import { useScrollMemory } from '@/navigation/page-memory';
import { PageWidth, usePagePad } from '@/components/layout/PageWidth';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { ChevronDown, FileSpreadsheet, Plus } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { PopoverCard, usePopover } from '@/features/students/list/Popover';
import { ActionRow } from '@/features/students/list/StudentDetails';
import { useMinWidth } from '@/hooks/useBreakpoint';
import {
  ClassChips,
  ClassColumn,
  ClassHeading,
  EmptyClass,
  EmptyYear,
  LoadError,
  MENU_ITEMS,
  NoMatch,
  SubjectCard,
  SubjectFacts,
  SubjectSkeletons,
  SubjectTable,
  SubjectTitle,
  runMenu,
} from './parts';
import type { SubjectsView } from './view';

export function WideSubjects({ v }: { v: SubjectsView }) {
  const memory = useScrollMemory('list', `${v.year} ${v.cls}`);
  const table = useMinWidth('lg');
  const laptop = useMinWidth('xl');
  const pad = usePagePad();
  const s = v.viewing;

  const classBody = !v.hasSubjects ? (
    <EmptyClass v={v} />
  ) : !v.tree.length ? (
    <NoMatch v={v} />
  ) : table ? (
    <SubjectTable v={v} />
  ) : (
    <View className="gap-2.5">
      {v.tree.map((n) => (
        <SubjectCard key={n.s.id} n={n} onOpen={v.openSubject} />
      ))}
    </View>
  );

  return (
    <View testID="subjects-wide" className="flex-1 bg-slate-50">
      <PageWidth inset={pad} className="flex-1">
        <View
          className="z-40 flex-row flex-wrap items-end gap-x-4 gap-y-3 pb-3 pt-5"
          style={{ paddingHorizontal: pad }}
        >
          <View className="min-w-[240px] flex-1">
            <Text weight="bold" accessibilityRole="header" className="text-[26px] leading-8">
              Subjects
            </Text>
            <Text
              accessibilityLiveRegion="polite"
              tabular
              className="text-sm leading-5 text-slate-500"
            >
              {v.subtitle}
            </Text>
          </View>
          <View className="flex-row flex-wrap items-center gap-2">
            <SegmentedControl
              accessibilityLabel="Year"
              segments={v.years.map((y) => ({
                value: String(y),
                label: String(y),
                testID: `subject-year-${y}`,
              }))}
              value={String(v.year)}
              onChange={(y) => v.setYear(Number(y))}
            />
            <ExcelMenu v={v} />
            <Pressable
              testID="add-subject"
              accessibilityRole="button"
              onPress={v.onAdd}
              className="min-h-11 flex-row items-center gap-2 rounded-[12px] bg-slate-900 px-4 hover:bg-slate-800"
            >
              <Icon icon={Plus} size={16} rawColor="#ffffff" />
              <Text weight="semibold" className="text-sm text-white">
                Add subject
              </Text>
            </Pressable>
          </View>
        </View>

        {v.state !== 'list' ? (
          <ScrollView className="flex-1" contentContainerStyle={{ padding: pad, paddingTop: 8 }}>
            {v.state === 'loading' ? (
              <SubjectSkeletons rows={8} />
            ) : v.state === 'error' ? (
              <LoadError v={v} />
            ) : (
              <EmptyYear v={v} />
            )}
          </ScrollView>
        ) : table ? (
          <View className="flex-1 flex-row gap-5" style={{ paddingHorizontal: pad }}>
            <ScrollView className="grow-0" contentContainerClassName="pb-6 pt-2">
              <ClassColumn v={v} width={laptop ? 220 : 190} />
            </ScrollView>
            <ScrollView {...memory} className="flex-1" contentContainerClassName="gap-3 pb-8 pt-2">
              <ClassHeading v={v} search />
              {classBody}
            </ScrollView>
          </View>
        ) : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="max-h-[56px] grow-0"
              contentContainerStyle={{ gap: 6, paddingHorizontal: pad, paddingVertical: 8 }}
            >
              <ClassChips v={v} />
            </ScrollView>
            <ScrollView
              {...memory}
              className="flex-1"
              contentContainerStyle={{ gap: 12, paddingHorizontal: pad, paddingBottom: 32 }}
            >
              <ClassHeading v={v} />
              {classBody}
            </ScrollView>
          </>
        )}
      </PageWidth>

      {/* Tablet portrait: the subject in a dialog. */}
      <Dialog
        open={!table && s !== null}
        onClose={v.closeSubject}
        title={s?.name ?? ''}
        size="lg"
        testID="subject-details"
        footer={
          s ? (
            <>
              <Pressable
                testID="subject-delete"
                accessibilityRole="button"
                onPress={() => v.onDelete(s)}
                className="min-h-10 items-center justify-center rounded-md border border-red-300 bg-white px-4 hover:bg-red-50"
              >
                <Text weight="semibold" className="text-sm text-red-700">
                  Delete
                </Text>
              </Pressable>
              {s.subject_type === 'main' ? (
                <Button
                  variant="outline"
                  label="Add paper"
                  onPress={() => v.onAddPaper(s)}
                  testID="subject-add-paper"
                />
              ) : null}
              <Button label="Edit" onPress={() => v.onEdit(s)} testID="subject-edit" />
            </>
          ) : null
        }
      >
        {s ? (
          <View className="gap-4">
            <SubjectTitle s={s} v={v} noName />
            <SubjectFacts s={s} v={v} />
          </View>
        ) : null}
      </Dialog>
    </View>
  );
}

/** "Excel ⌄": Import from Excel and the template. */
function ExcelMenu({ v }: { v: SubjectsView }) {
  const pop = usePopover();
  return (
    <>
      <Pressable
        ref={pop.ref}
        testID="subjects-excel"
        accessibilityRole="button"
        accessibilityLabel="Excel"
        accessibilityState={{ expanded: pop.isOpen }}
        onPress={pop.toggle}
        className="min-h-11 flex-row items-center gap-1.5 rounded-[12px] border border-slate-300 bg-white pl-3 pr-3 hover:bg-slate-50"
      >
        <Icon icon={FileSpreadsheet} size={16} rawColor="#0f172a" />
        <Text weight="semibold" className="text-sm">
          Excel
        </Text>
        <Icon icon={ChevronDown} size={16} rawColor="#64748b" />
      </Pressable>
      <PopoverCard
        pop={pop}
        width={300}
        align="right"
        role="menu"
        label="Excel"
        testID="subjects-excel-menu"
      >
        {MENU_ITEMS.map((m) => (
          <ActionRow
            key={m.id}
            a={m}
            tile={false}
            testID={`subjects-excel-${m.id}`}
            onPress={() => {
              pop.close();
              runMenu(v, m.id);
            }}
          />
        ))}
      </PopoverCard>
    </>
  );
}
