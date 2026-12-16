/**
 * Marks entry on tablets and laptops (mockup rows "Laptop", "Tablet landscape", "Tablet
 * portrait"): title with Exam and Class buttons, the subject card, search and chips, then a table
 * with the mark boxes. Enter or ↓ goes down a column, Tab goes across. A dark save bar floats at
 * the bottom while there are unsaved marks. Wide laptops add a panel on the right with the
 * subjects (or the student that is open); tablets pick the subject from a dropdown and show a
 * student in a dialog.
 */
import { useEffect, useRef, useState } from 'react';
import { PageWidth } from '@/components/layout/PageWidth';
import { Pressable, useWindowDimensions, View, type TextInput } from 'react-native';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Icon } from '@/components/ui/Icon';
import { ChevronDown, ChevronLeft, ChevronRight, XIcon } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { PopoverCard, usePopover } from '@/features/students/list/Popover';
import { cn } from '@/lib/utils';
import type { MarksV } from './MarksEntryScreen';
import {
  DarkToast,
  FilterChip,
  INK,
  LINE_FG,
  LoadingRows,
  MarkBox,
  MarksSearch,
  MUTED,
  PickerButton,
  PROG_FG,
  ProgressBar,
  PublishedNote,
  ROW_BG,
  Spinner,
  StateMessage,
} from './parts';
import { ExamBadge, StudentLines, SubjectRows, YearChips } from './PhoneMarks';
import type { MarkRowView } from './view';

export function WideMarks({ v }: { v: MarksV }) {
  const { width } = useWindowDimensions();
  const panel = width >= 1300;
  const pad = width >= 1300 ? 24 : width >= 1024 ? 20 : 16;
  const statusW = width < 1000 ? 120 : 150;
  const examPop = usePopover();
  const classPop = usePopover();
  const subjectPop = usePopover();
  const refs = useRef(new Map<string, TextInput>());

  useEffect(() => {
    if (v.examPickSignal) examPop.open();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when asked
  }, [v.examPickSignal]);

  const showList = !v.loading && !v.message;
  const cols = v.cols;
  const focus = (row: number, col: number) => {
    const r = v.rows[row];
    if (r) refs.current.get(`${r.studentId}:${col}`)?.focus();
  };

  const subtitle = [
    v.exam ? `${v.exam.exam_name} ${v.year}` : '',
    v.classShort ? `Class ${v.classShort}` : '',
    showList ? `${v.allRows.length.toLocaleString('en-US')} students` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const row = (r: MarkRowView, i: number) => (
    <View
      key={r.studentId}
      testID={`marks-row-${r.roll}`}
      className="min-h-[52px] flex-row items-center border-b border-slate-100"
      style={{ backgroundColor: ROW_BG[r.tone] }}
    >
      <Cell className="w-14 items-end">
        <Text weight="semibold" tabular className="text-sm text-slate-500">
          {r.roll}
        </Text>
      </Cell>
      <Cell className="min-w-0 flex-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${r.name}, roll ${r.roll}. Open student`}
          onPress={() => v.openStudent(r.studentId)}
          className="self-start"
        >
          <Text weight="semibold" numberOfLines={1} className="text-[15px] hover:underline">
            {r.name}
          </Text>
          {r.tags ? <Text className="text-xs text-slate-500">{r.tags}</Text> : null}
        </Pressable>
      </Cell>
      {cols.map((c, ci) => (
        <Cell key={c.field} className="w-[84px] items-center">
          <MarkBox
            ref={(el) => {
              const k = `${r.studentId}:${ci}`;
              if (el) refs.current.set(k, el);
              else refs.current.delete(k);
            }}
            testID={`mark-${r.roll}-${c.field}`}
            value={r.texts[ci] ?? ''}
            max={c.max}
            over={ci in r.over}
            placeholder=""
            label={`${c.label} for roll ${r.roll}, ${r.name}, out of ${c.max}`}
            width={72}
            height={40}
            fontSize={16}
            onChange={(t) => v.setCell(r.studentId, ci, t)}
            onSubmit={() => focus(i + 1, ci)}
            onKeyStep={(step) => focus(i + step, ci)}
          />
        </Cell>
      ))}
      <Cell className="w-20 items-end">
        <Text
          weight="semibold"
          tabular
          className="text-[15px]"
          style={{ color: r.total === '—' ? '#94a3b8' : INK }}
        >
          {r.total === '—' ? '—' : `${r.total}/${v.subject?.full_mark ?? 0}`}
        </Text>
      </Cell>
      <Cell style={{ width: statusW }}>
        <Text numberOfLines={2} className="text-[13px]" style={{ color: LINE_FG[r.tone] }}>
          {r.status}
        </Text>
      </Cell>
    </View>
  );

  const q = v.search.trim();

  return (
    <View className="flex-1 bg-slate-50">
      <PageWidth inset={pad} full className="flex-1">
        {/* Title and pickers */}
        <View
          className="z-10 flex-row flex-wrap items-end gap-x-4 gap-y-3 pb-3 pt-5"
          style={{ paddingHorizontal: pad }}
        >
          <View className="min-w-[260px] flex-1">
            <Text weight="bold" accessibilityRole="header" className="text-[26px] leading-8">
              Marks entry
            </Text>
            {subtitle ? <Text className="text-sm leading-5 text-slate-500">{subtitle}</Text> : null}
          </View>
          {v.noPickers ? null : (
            <View className="flex-row items-center gap-2">
              <PickerButton
                ref={examPop.ref}
                className="w-[210px]"
                label="Exam"
                value={v.exam ? `${v.exam.exam_name} ${v.year}` : 'Pick'}
                onPress={examPop.toggle}
                testID="marks-exam"
              />
              <PickerButton
                ref={classPop.ref}
                className="w-40"
                label="Class"
                value={v.classShort || 'Pick'}
                onPress={classPop.toggle}
                disabled={!v.exam}
                testID="marks-class"
              />
            </View>
          )}
        </View>

        <View className="flex-1 flex-row gap-4 pb-4" style={{ paddingHorizontal: pad }}>
          <View className="min-w-0 flex-1 gap-2.5">
            {v.subjectBar && v.subject && v.subjectProg ? (
              <View className="flex-row items-center gap-2 rounded-[12px] border border-slate-200 bg-white px-3 py-2.5">
                <SquareArrow side="left" onPress={v.prevSubject} />
                <Pressable
                  ref={subjectPop.ref}
                  testID="marks-subject"
                  accessibilityRole="button"
                  accessibilityLabel={`Subject: ${v.subject.name}. ${panel ? '' : 'Change'}`}
                  disabled={panel}
                  onPress={subjectPop.toggle}
                  className="min-h-11 min-w-0 flex-1 flex-row items-center gap-2 rounded-[10px] px-2"
                >
                  <View className="min-w-0 flex-1">
                    <Text weight="semibold" numberOfLines={1} className="text-lg leading-6">
                      {v.subject.name}
                    </Text>
                    <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-600">
                      {v.subjectMeta}
                    </Text>
                  </View>
                  {panel ? null : <Icon icon={ChevronDown} size={18} rawColor={MUTED} />}
                </Pressable>
                <View className="items-end gap-1">
                  <Text
                    weight="semibold"
                    className="text-[13px]"
                    style={{ color: PROG_FG[v.subjectProg.tone] }}
                  >
                    {v.subjectProg.tone === 'limits'
                      ? v.subjectProg.text
                      : `${v.subjectProg.text} entered`}
                  </Text>
                  <ProgressBar
                    width={120}
                    height={5}
                    ratio={v.subjectProg.ratio}
                    tone={v.subjectProg.tone}
                  />
                </View>
                <SquareArrow side="right" onPress={v.nextSubject} />
              </View>
            ) : null}

            {v.published && (showList || v.subjectBar) ? (
              <PublishedNote text={v.published} />
            ) : null}

            {v.loading ? (
              <View className="flex-1 rounded-[12px] border border-slate-200 bg-white">
                <LoadingRows wide />
              </View>
            ) : v.message ? (
              <View className="flex-1 rounded-[12px] border border-slate-200 bg-white">
                <StateMessage msg={v.message} testID="marks-message" />
              </View>
            ) : (
              <>
                <View className="flex-row flex-wrap items-center gap-2">
                  <View className="w-[300px] min-w-[200px] shrink flex-row">
                    <MarksSearch value={v.search} onChange={v.setSearch} height={40} />
                  </View>
                  {v.chips.map((c) => (
                    <FilterChip
                      key={c.key}
                      chip={c}
                      on={v.filter === c.key}
                      onPress={() => v.setFilter(c.key)}
                    />
                  ))}
                </View>

                <View className="flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white">
                  <ScrollView
                    stickyHeaderIndices={[v.scopeNote ? 1 : 0]}
                    keyboardShouldPersistTaps="handled"
                  >
                    {v.scopeNote ? (
                      <Text className="bg-slate-50 px-3 py-2 text-[13px] text-slate-600">
                        {v.scopeNote}
                      </Text>
                    ) : null}
                    <View className="flex-row items-center border-b border-slate-200 bg-slate-50">
                      <Th className="w-14 items-end">Roll</Th>
                      <Th className="flex-1">Student</Th>
                      {cols.map((c) => (
                        <Th key={c.field} className="w-[84px] items-center">
                          {c.label === 'Marks' ? `Marks /${c.max}` : `${c.label} /${c.max}`}
                        </Th>
                      ))}
                      <Th className="w-20 items-end">Total</Th>
                      <Th style={{ width: statusW }}>Status</Th>
                    </View>
                    {v.rows.length === 0 ? (
                      <Text className="px-6 py-10 text-center text-[15px] text-slate-600">
                        {q
                          ? `No student matches “${q}” in ${v.classShort}.`
                          : 'No student in this view.'}
                      </Text>
                    ) : (
                      v.rows.map(row)
                    )}
                  </ScrollView>
                </View>
                {v.unsaved > 0 ? (
                  <View className="h-14" />
                ) : (
                  <Text className="h-[18px] text-[13px] leading-[18px] text-slate-500">
                    Enter or ↓ goes to the next student. Tab goes across. Typing over the limit
                    turns the box red.
                  </Text>
                )}
              </>
            )}
            <SaveBar v={v} />
          </View>

          {panel ? (
            <View className="w-[330px] overflow-hidden rounded-[12px] border border-slate-200 bg-white">
              {v.student ? (
                <StudentPanel v={v} />
              ) : v.subjects.length && v.subjectBar ? (
                <>
                  <View className="border-b border-slate-100 px-4 pb-2 pt-3.5">
                    <Text weight="semibold" accessibilityRole="header" className="text-base">
                      Subjects in {v.classShort}
                    </Text>
                    <Text className="text-[13px] text-slate-500">
                      Students with marks, per subject
                    </Text>
                  </View>
                  <ScrollView contentContainerClassName="px-2 pb-2.5 pt-1.5">
                    <SubjectRows v={v} onPick={v.pickSubject} compact />
                  </ScrollView>
                </>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Popovers */}
        <PopoverCard pop={examPop} width={380} align="right" label="Exams" testID="marks-exam-pop">
          <ExamPicker v={v} onDone={examPop.close} />
        </PopoverCard>
        <PopoverCard
          pop={classPop}
          width={340}
          align="right"
          label="Classes"
          testID="marks-class-pop"
        >
          <ScrollView contentContainerClassName="px-3 py-2">
            <Text className="py-1 text-xs text-slate-500">{v.classNote}</Text>
            {v.classRows.map((c) => (
              <View
                key={c.cls}
                className="min-h-[52px] flex-row items-center gap-2 border-b border-slate-100 py-1.5"
              >
                <View className="min-w-0 flex-1">
                  <Text weight="semibold" className="text-sm">
                    {c.label}
                  </Text>
                  <Text className="text-xs text-slate-500">{c.note}</Text>
                </View>
                <View className="flex-row flex-wrap justify-end gap-1.5">
                  {(c.sections.length ? c.sections : ['']).map((s) => {
                    const on = v.cls === c.cls && (s === '' || v.section === s);
                    return (
                      <Pressable
                        key={s || 'pick'}
                        accessibilityRole="button"
                        accessibilityLabel={s ? `${c.label} ${s}` : `Pick ${c.label}`}
                        accessibilityState={{ selected: on }}
                        onPress={() => {
                          classPop.close();
                          v.pickClass(c.cls, s);
                        }}
                        className={cn(
                          'min-h-10 min-w-10 items-center justify-center rounded-[10px] border px-2.5',
                          on
                            ? 'border-slate-900 bg-slate-900'
                            : 'border-slate-300 bg-white hover:bg-slate-50',
                        )}
                      >
                        <Text
                          weight="semibold"
                          className={cn('text-sm', on ? 'text-white' : 'text-slate-900')}
                        >
                          {s || 'Pick'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>
        </PopoverCard>
        {panel ? null : (
          <PopoverCard pop={subjectPop} width={420} label="Subjects" testID="marks-subject-pop">
            <ScrollView contentContainerClassName="p-1">
              <SubjectRows
                v={v}
                compact
                onPick={(id) => {
                  subjectPop.close();
                  v.pickSubject(id);
                }}
              />
            </ScrollView>
          </PopoverCard>
        )}

        {/* Tablets: the student in a dialog */}
        {panel ? null : (
          <AnimatedModal
            visible={v.student !== null}
            variant="center"
            scrimOpacity={0.45}
            onRequestClose={() => v.openStudent(null)}
          >
            <View className="flex-1 items-center justify-center p-6">
              <Pressable
                accessibilityLabel="Close"
                className="absolute inset-0"
                onPress={() => v.openStudent(null)}
              />
              <View
                accessibilityViewIsModal
                className="max-h-[80%] w-full max-w-[460px] rounded-[16px] bg-white"
                style={{ boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.35)' }}
              >
                <StudentPanel v={v} />
              </View>
            </View>
          </AnimatedModal>
        )}
      </PageWidth>
    </View>
  );
}

/** Floats over the bottom of the table while there are unsaved marks (and the "Saved" toast). */
function SaveBar({ v }: { v: MarksV }) {
  if (!v.unsaved && !v.toast) return null;
  return (
    <View pointerEvents="box-none" className="absolute inset-x-0 bottom-2 items-center gap-2">
      {v.toast ? <DarkToast text={v.toast} /> : null}
      {v.unsaved > 0 ? (
        <View
          testID="marks-save-bar"
          className="w-[560px] max-w-full flex-row items-center gap-2.5 rounded-[14px] bg-slate-900 py-2.5 pl-4 pr-2.5"
          style={{ boxShadow: '0 14px 30px -10px rgba(15, 23, 42, 0.55)' }}
        >
          <Text
            accessibilityLiveRegion="polite"
            className="min-w-0 flex-1 text-sm leading-[19px]"
            style={{ color: v.saveNote.danger ? '#ffa2a2' : '#ffffff' }}
          >
            {v.saveNote.text}
          </Text>
          <Pressable
            testID="marks-discard"
            accessibilityRole="button"
            disabled={v.saving}
            onPress={v.discard}
            className="min-h-11 items-center justify-center rounded-[10px] border border-slate-600 px-3.5 active:bg-slate-800"
          >
            <Text weight="semibold" className="text-sm text-white">
              Discard
            </Text>
          </Pressable>
          <Pressable
            testID="save-marks"
            accessibilityRole="button"
            accessibilityState={{ busy: v.saving }}
            disabled={v.saving}
            onPress={() => v.save()}
            className={cn(
              'min-h-11 flex-row items-center justify-center gap-2 rounded-[10px] bg-white px-4 active:opacity-80',
              v.saving && 'opacity-70',
            )}
          >
            {v.saving ? <Spinner color={INK} /> : null}
            <Text weight="semibold" className="text-sm text-slate-900">
              {v.saving ? 'Saving…' : 'Save marks'}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Cell({
  children,
  className,
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: { width: number };
}) {
  return (
    <View className={cn('justify-center px-3 py-1.5', className)} style={style}>
      {children}
    </View>
  );
}

function Th({
  children,
  className,
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: { width: number };
}) {
  return (
    <View className={cn('px-3 py-2.5', className)} style={style}>
      <Text
        weight="semibold"
        numberOfLines={1}
        className="text-xs uppercase tracking-[0.04em] text-slate-500"
      >
        {children}
      </Text>
    </View>
  );
}

function SquareArrow({ side, onPress }: { side: 'left' | 'right'; onPress: (() => void) | null }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={side === 'left' ? 'Previous subject' : 'Next subject'}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress ?? undefined}
      className={cn(
        'h-10 w-10 items-center justify-center rounded-[10px] border border-slate-300 bg-white hover:bg-slate-50',
        !onPress && 'opacity-40',
      )}
    >
      <Icon icon={side === 'left' ? ChevronLeft : ChevronRight} size={18} rawColor={INK} />
    </Pressable>
  );
}

function ExamPicker({ v, onDone }: { v: MarksV; onDone: () => void }) {
  const [year, setYear] = useState(v.year);
  const rows = v.examRowsFor(year);
  return (
    <ScrollView contentContainerClassName="p-2">
      <View className="px-1 pb-2">
        <YearChips years={v.years} year={year} onPick={setYear} />
      </View>
      <View>
        {rows.length === 0 ? (
          <Text className="py-4 text-center text-sm text-slate-500">No exams in {year}.</Text>
        ) : null}
        {rows.map(({ exam, view }) => {
          const on = year === v.year && exam.exam_name === v.exam?.exam_name;
          return (
            <Pressable
              key={exam.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                onDone();
                v.pickExam(year, exam.exam_name);
              }}
              className={cn(
                'min-h-14 flex-row items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 hover:bg-slate-50',
                on && 'bg-slate-100 hover:bg-slate-100',
              )}
              style={{ opacity: view.off && !on ? 0.55 : 1 }}
            >
              <View className="min-w-0 flex-1">
                <Text weight="semibold" className="text-sm">
                  {view.name}
                </Text>
                <Text className="text-xs text-slate-500">{view.line}</Text>
              </View>
              <ExamBadge badge={view.badge} />
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

function StudentPanel({ v }: { v: MarksV }) {
  const s = v.student;
  if (!s) return null;
  return (
    <View className="shrink">
      <View className="flex-row items-start gap-2 border-b border-slate-100 pb-2.5 pl-4 pr-3 pt-3.5">
        <View className="min-w-0 flex-1">
          <Text weight="semibold" accessibilityRole="header" className="text-lg leading-6">
            {s.name}
          </Text>
          <Text className="text-[13px] leading-[18px] text-slate-600">{s.meta}</Text>
          <Text className="pt-0.5 text-xs leading-4 text-slate-500">{s.count}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close student"
          onPress={() => v.openStudent(null)}
          className="h-9 w-9 items-center justify-center rounded-[10px] hover:bg-slate-100"
        >
          <Icon icon={XIcon} size={18} rawColor="#475569" />
        </Pressable>
      </View>
      <ScrollView contentContainerClassName="px-2 pb-2.5 pt-1">
        <StudentLines v={v} />
      </ScrollView>
    </View>
  );
}
