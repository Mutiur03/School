/**
 * Marks entry on a phone (mockup row "Phone"): Exam and Class buttons, the subject bar with ‹ ›,
 * search and "One by one", filter chips, then one row per student with the mark boxes. While
 * there are unsaved marks a "Discard / Save marks" bar takes the bottom tabs' place. The ⋯ in the
 * navbar opens the page menu. Sheets: exam, class, subject, student, menu.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Keyboard,
  Search,
  SlidersHorizontal,
  TrendingUp,
} from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { ListSheet, SheetButton } from '@/features/students/list/ListSheet';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import type { MarksV, MenuItemView } from './MarksEntryScreen';
import {
  DarkToast,
  FilterChip,
  INK,
  LINE_FG,
  LoadingRows,
  MarkBox,
  MUTED,
  PickerButton,
  PROG_FG,
  ProgressBar,
  PublishedNote,
  RED,
  ROW_BG,
  Spinner,
  StateMessage,
} from './parts';
import { QuickEntry } from './QuickEntry';
import type { MarkRowView } from './view';

type Sheet = 'exam' | 'class' | 'subject' | 'menu' | null;

const BADGE = {
  green: { bg: '#ecfdf5', fg: '#047857' },
  blue: { bg: '#eff6ff', fg: '#1d4ed8' },
  grey: { bg: '#f1f5f9', fg: '#475569' },
} as const;

export const MENU_ICON = { pad: Keyboard, limits: SlidersHorizontal, results: TrendingUp };

/** "Bangla 1st Paper" → "Bangla 1st" for the student sheet's button. */
export const shortSubject = (name: string) => name.replace(/ Paper$/, '');

export function PhoneMarks({ v }: { v: MarksV }) {
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState<Sheet>(null);
  const refs = useRef(new Map<string, TextInput>());

  // "Pick an exam" in a message opens the exam sheet.
  useEffect(() => {
    if (v.examPickSignal) setSheet('exam');
  }, [v.examPickSignal]);

  const showList = !v.loading && !v.message;
  const cols = v.cols;
  const stacked = cols.length > 2;
  const boxW = cols.length === 1 ? 72 : 54;

  const focus = (row: number, col: number) => {
    const r = v.rows[row];
    if (r) refs.current.get(`${r.studentId}:${col}`)?.focus();
  };
  /** Number pad "next": across the row, then the next student's first box. */
  const next = (row: number, col: number) =>
    col < cols.length - 1 ? focus(row, col + 1) : focus(row + 1, 0);

  const box = (r: MarkRowView, row: number, col: number, width?: number) => {
    const c = cols[col]!;
    return (
      <MarkBox
        ref={(el) => {
          const k = `${r.studentId}:${col}`;
          if (el) refs.current.set(k, el);
          else refs.current.delete(k);
        }}
        testID={`mark-${r.roll}-${c.field}`}
        value={r.texts[col] ?? ''}
        max={c.max}
        over={col in r.over}
        placeholder={stacked ? '—' : `/${c.max}`}
        label={`${c.label} for roll ${r.roll}, ${r.name}, out of ${c.max}`}
        width={width}
        onChange={(t) => v.setCell(r.studentId, col, t)}
        onSubmit={() => next(row, col)}
        onKeyStep={(step) => focus(row + step, col)}
      />
    );
  };

  const header = (
    <View
      key="head"
      className="h-8 flex-row items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3"
    >
      <Head className="w-7 text-right">Roll</Head>
      <Head className="flex-1 pl-1">Student</Head>
      {stacked
        ? null
        : cols.map((c) => (
            <Head key={c.field} className="text-center" style={{ width: boxW }}>
              {cols.length === 1 ? `/${c.max}` : `${c.label} /${c.max}`}
            </Head>
          ))}
      <Head className="w-[38px] text-right">Total</Head>
    </View>
  );

  const rowsView = v.rows.map((r, i) => (
    <View
      key={r.studentId}
      testID={`marks-row-${r.roll}`}
      className={cn('border-b border-slate-100', stacked ? 'px-3 pb-2.5 pt-1.5' : '')}
      style={{ backgroundColor: ROW_BG[r.tone] }}
    >
      <View className={cn('flex-row items-center gap-1.5', !stacked && 'min-h-16 px-3 py-1')}>
        <Text weight="semibold" tabular className="w-7 text-right text-sm text-slate-500">
          {r.roll}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${r.name}, roll ${r.roll}. ${r.line}. Open student`}
          onPress={() => v.openStudent(r.studentId)}
          className="min-h-12 min-w-0 flex-1 justify-center pl-1"
        >
          <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-5">
            {r.name}
          </Text>
          <Text numberOfLines={1} className="text-xs leading-4" style={{ color: LINE_FG[r.tone] }}>
            {r.line}
          </Text>
        </Pressable>
        {stacked ? null : cols.map((_, c) => <View key={c}>{box(r, i, c, boxW)}</View>)}
        <Text
          weight="semibold"
          tabular
          className="w-[38px] text-right text-[15px]"
          style={{ color: r.total === '—' ? '#94a3b8' : INK }}
        >
          {r.total}
        </Text>
      </View>
      {stacked ? (
        <View className="flex-row gap-2 pl-[38px]">
          {cols.map((c, ci) => (
            <View key={c.field} className="flex-1 gap-1">
              <Text weight="semibold" className="text-[11px] text-slate-500">
                {c.label} /{c.max}
              </Text>
              {box(r, i, ci)}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  ));

  const noMatch = showList && v.rows.length === 0;
  const q = v.search.trim();

  return (
    <View className="flex-1 bg-white">
      <NavbarSlot
        more={{
          label: 'Marks entry options',
          onPress: () => setSheet('menu'),
          testID: 'marks-more',
        }}
        hideTabs={v.unsaved > 0}
      />

      {v.noPickers ? null : (
        <View className="flex-row gap-2 px-3 pt-2.5">
          <PickerButton
            className="flex-1"
            label="Exam"
            value={v.exam ? `${v.exam.exam_name} ${v.year}` : 'Pick'}
            onPress={() => setSheet('exam')}
            testID="marks-exam"
          />
          <PickerButton
            className="flex-1"
            label="Class"
            value={v.classShort || 'Pick'}
            onPress={() => setSheet('class')}
            disabled={!v.exam}
            testID="marks-class"
          />
        </View>
      )}

      {v.subjectBar && v.subject && v.subjectProg ? (
        <View className="flex-row items-center px-1.5 pt-2">
          <ArrowButton side="left" onPress={v.prevSubject} />
          <Pressable
            testID="marks-subject"
            accessibilityRole="button"
            accessibilityLabel={`Subject: ${v.subject.name}, ${v.subjectProg.text} entered. Change`}
            onPress={() => setSheet('subject')}
            className="min-h-[52px] min-w-0 flex-1 justify-center rounded-[12px] bg-slate-100 px-2.5 py-1"
          >
            <View className="flex-row items-center gap-1.5">
              <Text
                weight="semibold"
                numberOfLines={1}
                className="min-w-0 flex-1 text-base leading-[21px]"
              >
                {v.subject.name}
              </Text>
              <Text
                weight="semibold"
                className="text-xs"
                style={{ color: PROG_FG[v.subjectProg.tone] }}
              >
                {v.subjectProg.text}
              </Text>
              <Icon icon={ChevronDown} size={16} rawColor={MUTED} />
            </View>
            <View className="mt-0.5 flex-row items-center gap-2">
              <Text numberOfLines={1} className="min-w-0 flex-1 text-xs text-slate-600">
                {v.subjectMeta}
              </Text>
              <ProgressBar width={64} ratio={v.subjectProg.ratio} tone={v.subjectProg.tone} />
            </View>
          </Pressable>
          <ArrowButton side="right" onPress={v.nextSubject} />
        </View>
      ) : null}

      {v.published && (showList || v.subjectBar) ? (
        <PublishedNote text={v.published} className="mx-3 mt-2" />
      ) : null}

      {v.loading ? (
        <LoadingRows />
      ) : v.message ? (
        <StateMessage msg={v.message} testID="marks-message" />
      ) : (
        <ScrollView
          className="flex-1"
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          stickyHeaderIndices={[2]}
          contentContainerStyle={{ paddingBottom: 24 }}
        >
          <View className="flex-row gap-2 px-3 pb-1 pt-2.5">
            <View className="min-w-0 flex-1 justify-center">
              <View pointerEvents="none" className="absolute left-3 z-10">
                <Icon icon={Search} size={18} rawColor={MUTED} />
              </View>
              <TextInput
                testID="marks-search"
                accessibilityLabel="Search students"
                value={v.search}
                onChangeText={v.setSearch}
                placeholder="Name or roll"
                placeholderTextColor="#94a3b8"
                returnKeyType="search"
                autoCorrect={false}
                className="h-11 rounded-[12px] bg-slate-100 pl-10 pr-3 text-[15px]"
                style={{ color: INK }}
              />
            </View>
            {v.canQuick ? (
              <Pressable
                testID="marks-one-by-one"
                accessibilityRole="button"
                onPress={() => v.openQuick()}
                className="min-h-11 flex-row items-center gap-1.5 rounded-[12px] border border-slate-300 bg-white px-3 active:bg-slate-50"
              >
                <Icon icon={Keyboard} size={18} rawColor={INK} />
                <Text weight="semibold" className="text-sm">
                  One by one
                </Text>
              </Pressable>
            ) : null}
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-1.5 px-3 pb-2 pt-1.5"
          >
            {v.chips.map((c) => (
              <FilterChip
                key={c.key}
                chip={c}
                on={v.filter === c.key}
                onPress={() => v.setFilter(c.key)}
              />
            ))}
          </ScrollView>
          <View className="border-t border-slate-200 bg-white">{header}</View>
          {v.scopeNote ? (
            <Text className="bg-slate-50 px-3 py-2 text-[13px] leading-[18px] text-slate-600">
              {v.scopeNote}
            </Text>
          ) : null}
          {noMatch ? (
            <View className="items-center gap-1.5 px-6 py-10">
              <Text weight="semibold" className="text-center text-base">
                {q ? `No student matches “${q}”` : 'Nothing here'}
              </Text>
              <Text className="text-center text-sm text-slate-500">
                {q
                  ? `Search by name or roll number in ${v.classShort}.`
                  : 'Every student in this view is done.'}
              </Text>
            </View>
          ) : (
            rowsView
          )}
        </ScrollView>
      )}

      {v.toast && !v.quick.open ? (
        <View
          pointerEvents="none"
          className="absolute inset-x-3"
          style={{ bottom: v.unsaved ? 140 : 16 }}
        >
          <DarkToast text={v.toast} />
        </View>
      ) : null}

      {v.unsaved > 0 ? (
        <View
          testID="marks-save-bar"
          className="gap-2 border-t border-slate-200 bg-white px-3 pt-2.5"
          style={{
            paddingBottom: insets.bottom + 16,
            boxShadow: '0 -6px 16px -8px rgba(15, 23, 42, 0.18)',
          }}
        >
          <Text
            accessibilityLiveRegion="polite"
            className="text-center text-[13px] leading-[18px]"
            style={{ color: v.saveNote.danger ? RED : '#475569' }}
          >
            {v.saveNote.text}
          </Text>
          <View className="flex-row gap-2">
            <Pressable
              testID="marks-discard"
              accessibilityRole="button"
              disabled={v.saving}
              onPress={v.discard}
              className="min-h-[52px] items-center justify-center rounded-[12px] border border-slate-300 bg-white px-[18px] active:bg-slate-50"
            >
              <Text weight="semibold" className="text-[15px]">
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
                'min-h-[52px] flex-1 flex-row items-center justify-center gap-2 rounded-[12px] bg-slate-900 active:opacity-80',
                v.saving && 'opacity-70',
              )}
            >
              {v.saving ? <Spinner /> : null}
              <Text weight="semibold" className="text-[15px] text-white">
                {v.saving ? 'Saving…' : 'Save marks'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <ExamSheet v={v} open={sheet === 'exam'} onClose={() => setSheet(null)} />
      <ClassSheet v={v} open={sheet === 'class'} onClose={() => setSheet(null)} />
      <SubjectSheet v={v} open={sheet === 'subject'} onClose={() => setSheet(null)} />
      <StudentSheet v={v} />
      <MenuSheet items={v.menu} open={sheet === 'menu'} onClose={() => setSheet(null)} />
      {v.quick.open ? <QuickEntry v={v} /> : null}
    </View>
  );
}

function Head({
  children,
  className,
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: { width: number };
}) {
  return (
    <Text
      weight="semibold"
      numberOfLines={1}
      className={cn('text-xs uppercase tracking-[0.04em] text-slate-500', className)}
      style={style}
    >
      {children}
    </Text>
  );
}

function ArrowButton({ side, onPress }: { side: 'left' | 'right'; onPress: (() => void) | null }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={side === 'left' ? 'Previous subject' : 'Next subject'}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress ?? undefined}
      className={cn('h-[52px] w-11 items-center justify-center', !onPress && 'opacity-30')}
    >
      <Icon icon={side === 'left' ? ChevronLeft : ChevronRight} size={22} rawColor={INK} />
    </Pressable>
  );
}

/* ----------------------------------------------------------------- sheets */

export function YearChips({
  years,
  year,
  onPick,
}: {
  years: readonly number[];
  year: number;
  onPick: (y: number) => void;
}) {
  if (years.length < 2) return null;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Year" className="flex-row gap-1.5">
      {years.map((y) => {
        const on = y === year;
        return (
          <Pressable
            key={y}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onPick(y)}
            className={cn(
              'min-h-10 items-center justify-center rounded-[12px] border px-4',
              on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
            )}
          >
            <Text weight="semibold" className={cn('text-sm', on ? 'text-white' : 'text-slate-900')}>
              {y}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ExamBadge({ badge }: { badge: { text: string; tone: keyof typeof BADGE } | null }) {
  if (!badge) return null;
  return (
    <View className="rounded-full px-2 py-0.5" style={{ backgroundColor: BADGE[badge.tone].bg }}>
      <Text weight="semibold" className="text-xs" style={{ color: BADGE[badge.tone].fg }}>
        {badge.text}
      </Text>
    </View>
  );
}

function ExamSheet({ v, open, onClose }: { v: MarksV; open: boolean; onClose: () => void }) {
  const [year, setYear] = useState(v.year);
  useEffect(() => {
    if (open) setYear(v.year);
  }, [open, v.year]);
  const rows = v.examRowsFor(year);
  return (
    <ListSheet
      open={open}
      onClose={onClose}
      title="Exam"
      header={<YearChips years={v.years} year={year} onPick={setYear} />}
      testID="marks-exam-sheet"
    >
      <View accessibilityRole="radiogroup">
        {rows.length === 0 ? (
          <Text className="py-6 text-center text-sm text-slate-500">No exams in {year}.</Text>
        ) : null}
        {rows.map(({ exam, view }) => {
          const on = year === v.year && exam.exam_name === v.exam?.exam_name;
          return (
            <Pressable
              key={exam.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => {
                onClose();
                v.pickExam(year, exam.exam_name);
              }}
              className="min-h-16 flex-row items-center gap-3 border-b border-slate-100"
              style={{ opacity: view.off && !on ? 0.55 : 1 }}
            >
              <View
                className="h-[22px] w-[22px] rounded-full bg-white"
                style={{ borderWidth: on ? 7 : 2, borderColor: on ? INK : '#94a3b8' }}
              />
              <View className="min-w-0 flex-1 py-2">
                <Text weight="semibold" className="text-[15px]">
                  {view.name}
                </Text>
                <Text className="text-[13px] text-slate-500">{view.line}</Text>
              </View>
              <ExamBadge badge={view.badge} />
            </Pressable>
          );
        })}
      </View>
    </ListSheet>
  );
}

function ClassSheet({ v, open, onClose }: { v: MarksV; open: boolean; onClose: () => void }) {
  const pick = (cls: number, section: string) => {
    onClose();
    v.pickClass(cls, section);
  };
  return (
    <ListSheet
      open={open}
      onClose={onClose}
      title={v.teacher ? 'Your class' : 'Class'}
      subtitle={v.classNote}
      testID="marks-class-sheet"
    >
      {v.classRows.map((c) => (
        <View
          key={c.cls}
          className="min-h-[60px] flex-row items-center gap-2.5 border-b border-slate-100 py-2"
        >
          <View className="min-w-0 flex-1">
            <Text weight="semibold" className="text-[15px]">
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
                  onPress={() => pick(c.cls, s)}
                  className={cn(
                    'min-h-11 min-w-11 items-center justify-center rounded-[12px] border px-3',
                    on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
                  )}
                >
                  <Text
                    weight="semibold"
                    className={cn('text-[15px]', on ? 'text-white' : 'text-slate-900')}
                  >
                    {s || 'Pick'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </ListSheet>
  );
}

export function SubjectRows({
  v,
  onPick,
  compact,
}: {
  v: MarksV;
  onPick: (id: number) => void;
  compact?: boolean;
}) {
  return (
    <View accessibilityRole="list" className="gap-0.5">
      {v.subjects.map(({ subject, meta, prog }) => {
        const on = subject.id === v.subject?.id;
        return (
          <Pressable
            key={subject.id}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${subject.name}, ${prog.text}`}
            onPress={() => onPick(subject.id)}
            className={cn(
              'flex-row items-center gap-3 rounded-[12px] px-3 active:bg-slate-50',
              compact ? 'min-h-[52px]' : 'min-h-[60px]',
              on && 'bg-slate-100',
            )}
          >
            <View className="min-w-0 flex-1 py-1.5">
              <Text
                weight="semibold"
                numberOfLines={1}
                className={compact ? 'text-sm' : 'text-[15px]'}
              >
                {subject.name}
              </Text>
              <Text numberOfLines={1} className="text-xs text-slate-500">
                {meta}
              </Text>
            </View>
            <View className="w-[76px] items-end gap-1">
              <Text weight="semibold" className="text-[13px]" style={{ color: PROG_FG[prog.tone] }}>
                {prog.text}
              </Text>
              <ProgressBar width={64} ratio={prog.ratio} tone={prog.tone} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function SubjectSheet({ v, open, onClose }: { v: MarksV; open: boolean; onClose: () => void }) {
  return (
    <ListSheet
      open={open}
      onClose={onClose}
      title={`Subjects in ${v.classShort}`}
      subtitle={v.exam ? `${v.exam.exam_name} · students with marks` : undefined}
      testID="marks-subject-sheet"
    >
      <SubjectRows
        v={v}
        onPick={(id) => {
          onClose();
          v.pickSubject(id);
        }}
      />
    </ListSheet>
  );
}

export function StudentLines({ v }: { v: MarksV }) {
  const s = v.student;
  if (!s) return null;
  return (
    <View>
      {s.lines.map((l) => (
        <View
          key={l.subjectId}
          className="min-h-[52px] flex-row items-center gap-3 border-b border-slate-100 py-1.5"
        >
          <View className="min-w-0 flex-1">
            <Text weight="semibold" numberOfLines={1} className="text-[15px]">
              {l.name}
            </Text>
            <Text numberOfLines={1} className="text-[13px] text-slate-500">
              {l.current ? (
                <Text weight="semibold" className="bg-[#eff6ff] text-[13px] text-[#1d4ed8]">
                  {'Showing now · '}
                </Text>
              ) : null}
              {l.note}
            </Text>
          </View>
          <Text
            weight="semibold"
            tabular
            className="text-[15px]"
            style={{ color: l.total === '—' ? '#94a3b8' : INK }}
          >
            {l.total}
          </Text>
        </View>
      ))}
    </View>
  );
}

function StudentSheet({ v }: { v: MarksV }) {
  const s = v.student;
  const subjectName = v.subject ? shortSubject(v.subject.name) : '';
  return (
    <ListSheet
      open={s !== null}
      onClose={() => v.openStudent(null)}
      testID="marks-student-sheet"
      header={
        s ? (
          <View className="gap-0.5">
            <Text weight="semibold" accessibilityRole="header" className="text-xl">
              {s.name}
            </Text>
            <Text className="text-sm text-slate-600">{s.meta}</Text>
            <Text className="text-[13px] text-slate-500">{s.count}</Text>
          </View>
        ) : null
      }
      footer={
        <>
          <SheetButton label="Close" grow onPress={() => v.openStudent(null)} />
          {s && s.index !== null && v.canQuick ? (
            <SheetButton
              label={`Enter ${subjectName}`}
              primary
              grow
              onPress={() => v.openQuick(s.index!, true)}
              testID="marks-student-enter"
            />
          ) : null}
        </>
      }
    >
      <StudentLines v={v} />
    </ListSheet>
  );
}

function MenuSheet({
  items,
  open,
  onClose,
}: {
  items: MenuItemView[];
  open: boolean;
  onClose: () => void;
}) {
  return (
    <ListSheet open={open} onClose={onClose} title="Marks entry" testID="marks-menu">
      {items.map((m) => (
        <Pressable
          key={m.label}
          accessibilityRole="button"
          onPress={() => {
            onClose();
            m.onPress();
          }}
          className="min-h-[60px] flex-row items-center gap-3 rounded-[12px] active:bg-slate-50"
        >
          <View className="h-10 w-10 items-center justify-center rounded-[12px] bg-slate-100">
            <Icon icon={MENU_ICON[m.icon]} size={20} rawColor={INK} />
          </View>
          <View className="min-w-0 flex-1">
            <Text weight="semibold" className="text-[15px]">
              {m.label}
            </Text>
            <Text className="text-[13px] text-slate-500">{m.hint}</Text>
          </View>
        </Pressable>
      ))}
    </ListSheet>
  );
}
