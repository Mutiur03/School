/**
 * Results on a phone (mockup row "Phone"): Exam and Class buttons, the status card with the pass
 * rate, search and "By roll / By merit", filter chips, then one row per student with the GPA and
 * grade. The download icon in the navbar opens the Downloads sheet. Sheets: exam, class (with
 * the group), downloads, student.
 */
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { ArrowDownWideNarrow, Download, FileText, Sheet as SheetIcon } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { MarksSearch, PickerButton, StateMessage } from '@/features/marks/parts';
import { YearChips } from '@/features/marks/PhoneMarks';
import { ListSheet } from '@/features/students/list/ListSheet';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { usePullRefresh } from '@/hooks/usePullRefresh';
import type { ResultsV } from './ClassResultsScreen';
import {
  GradeBadge,
  NoteBox,
  ResultToast,
  Segment,
  StatGrid,
  StatusTile,
  statusTone,
  StudentButtons,
  StudentWait,
  SubjectLines,
} from './parts';
import {
  INK,
  LINE_FG,
  notTakingNote,
  type ResultChip,
  shortColumn,
  subjectMarkRows,
  subjectStats,
} from './view';

type Sheet = 'exam' | 'class' | 'downloads' | null;

const BADGE = {
  green: { bg: '#ecfdf5', fg: '#047857' },
  grey: { bg: '#f1f5f9', fg: '#475569' },
} as const;

export function PhoneResults({ v }: { v: ResultsV }) {
  const pull = usePullRefresh();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [tab, setTab] = useState<'summary' | 'subjects'>('summary');
  const [subjectId, setSubjectId] = useState<number | null>(null);

  // "Pick an exam" in a message opens the exam sheet.
  useEffect(() => {
    if (v.examPickSignal) setSheet('exam');
  }, [v.examPickSignal]);

  const showList = !v.loading && !v.message;
  const st = v.phoneStatus;
  const q = v.search.trim();
  const merit = v.sort === 'merit';
  const bySub = tab === 'subjects' && v.subjects.length > 0;
  // The picked subject, or the first one the class (or group) takes.
  const subject = v.subjects.find((x) => x.id === subjectId) ?? v.subjects[0] ?? null;
  const sortLabel = merit ? (bySub ? 'By marks' : 'By merit') : 'By roll';

  return (
    <View className="flex-1 bg-white">
      <NavbarSlot
        more={
          v.downloads.length
            ? {
                label: 'Downloads',
                icon: Download,
                onPress: () => setSheet('downloads'),
                testID: 'results-downloads',
              }
            : undefined
        }
      />

      {v.noPickers ? null : (
        <View className="flex-row gap-2 px-3 pt-2.5">
          <PickerButton
            className="flex-1"
            label="Exam"
            value={v.exam ? `${v.exam.exam_name} ${v.year}` : 'Pick'}
            onPress={() => setSheet('exam')}
            testID="results-exam"
          />
          <PickerButton
            className="flex-1"
            label="Class"
            value={v.classShort || 'Pick'}
            onPress={() => setSheet('class')}
            disabled={!v.exam}
            testID="results-class"
          />
        </View>
      )}

      {v.loading ? (
        <Skeleton />
      ) : v.message ? (
        <StateMessage msg={v.message} testID="results-message" />
      ) : showList ? (
        <ScrollView
          refreshControl={<RefreshControl {...pull} />}
          className="flex-1"
          keyboardShouldPersistTaps="handled"
        >
          {st ? (
            <View
              testID="results-status"
              accessibilityLabel="Result status"
              className="mx-3 mt-2.5 overflow-hidden rounded-[12px] border"
              style={{ borderColor: statusTone(st).bd, backgroundColor: statusTone(st).bg }}
            >
              <View className="flex-row items-center gap-2.5 py-2.5 pl-3 pr-2.5">
                <StatusTile s={st} />
                <View className="min-w-0 flex-1">
                  <Text weight="semibold" className="text-[15px] leading-5">
                    {st.title}
                  </Text>
                  <Text className="text-[13px] leading-[18px] text-slate-600">{st.text}</Text>
                </View>
                {st.button ? (
                  <Pressable
                    testID={st.button === 'publish' ? 'results-publish-open' : 'results-hide-open'}
                    accessibilityRole="button"
                    onPress={st.button === 'publish' ? v.publish : v.hide}
                    className={cn(
                      'min-h-11 items-center justify-center rounded-[12px] px-3.5 active:opacity-80',
                      st.button === 'publish' ? 'bg-slate-900' : 'border border-slate-300 bg-white',
                    )}
                  >
                    <Text
                      weight="semibold"
                      className={cn(
                        'text-sm',
                        st.button === 'publish' ? 'text-white' : 'text-slate-900',
                      )}
                    >
                      {st.button === 'publish' ? 'Publish' : 'Hide'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {v.genBar ? (
                <View accessibilityRole="progressbar" className="gap-1.5 px-3 pb-2.5">
                  <View className="flex-row">
                    <Text className="flex-1 text-[13px] leading-[18px] text-slate-600">
                      {v.genBar.label}
                    </Text>
                    <Text weight="semibold" tabular className="text-[13px] leading-[18px]">
                      {v.genBar.count}
                    </Text>
                  </View>
                  <View className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                    <View
                      className="h-1.5 bg-[#059669]"
                      style={{ width: `${Math.round(v.genBar.ratio * 100)}%` }}
                    />
                  </View>
                </View>
              ) : null}
              <View
                className="flex-row border-t bg-white"
                style={{ borderColor: statusTone(st).bd }}
              >
                {[
                  { v: v.counts.rate, l: 'Pass rate' },
                  { v: String(v.counts.five), l: 'Got GPA 5.00' },
                  { v: v.counts.avg, l: 'Average GPA' },
                ].map((x) => (
                  <View key={x.l} className="flex-1 border-r border-slate-100 px-3 py-2">
                    <Text weight="semibold" tabular className="text-[17px] leading-[22px]">
                      {x.v}
                    </Text>
                    <Text numberOfLines={1} className="text-xs leading-4 text-slate-500">
                      {x.l}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <View className="mx-3 mt-2.5">
            <Segment
              label="Show"
              items={TABS}
              value={tab}
              onChange={setTab}
              height={40}
              className="gap-0.5 bg-slate-200 p-[3px]"
            />
          </View>
          {bySub && subject ? (
            <SubjectHead v={v} subjectId={subject.id} onPick={setSubjectId} />
          ) : null}

          <View className="flex-row items-center gap-2 px-3 pb-1 pt-3">
            <MarksSearch value={v.search} onChange={v.setSearch} filled height={44} />
            <Pressable
              testID="results-sort"
              accessibilityRole="button"
              accessibilityLabel={`Sort: ${sortLabel}. Change`}
              onPress={() => v.setSort(merit ? 'roll' : 'merit')}
              className="min-h-11 flex-row items-center gap-1.5 rounded-[12px] border border-slate-300 bg-white px-3 active:bg-slate-50"
            >
              <Icon icon={ArrowDownWideNarrow} size={18} rawColor={INK} />
              <Text weight="semibold" className="text-sm">
                {sortLabel}
              </Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="flex-grow-0"
            contentContainerClassName="gap-1.5 px-3 pb-2 pt-1.5"
          >
            {v.chips.map((c) => (
              <Chip
                key={c.key}
                chip={c}
                on={v.filter === c.key}
                onPress={() => v.setFilter(c.key)}
              />
            ))}
          </ScrollView>

          {bySub && subject ? (
            <SubjectList v={v} subjectId={subject.id} merit={merit} />
          ) : (
            <View accessibilityRole="list" className="px-3">
              {v.rows.map((r) => (
                <Pressable
                  key={r.id}
                  testID={`results-row-${r.roll}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.name}, roll ${r.roll}. GPA ${r.gpa}. Open result`}
                  onPress={() => v.openStudent(r.id)}
                  className="min-h-[68px] flex-row items-center gap-2.5 border-b border-slate-100 px-0.5 py-2 active:bg-slate-50"
                >
                  <Text
                    weight="semibold"
                    tabular
                    className="text-center text-sm text-slate-500"
                    style={{ width: merit ? 40 : 28 }}
                  >
                    {r.lead}
                  </Text>
                  <View className="min-w-0 flex-1 gap-px">
                    <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-5">
                      {r.name}
                    </Text>
                    <Text
                      numberOfLines={1}
                      className="text-[13px] leading-[18px]"
                      style={{ color: LINE_FG[r.lineTone] }}
                    >
                      {r.line}
                    </Text>
                  </View>
                  <View className="items-end gap-[3px]">
                    <Text
                      weight="bold"
                      tabular
                      className="text-base leading-5"
                      style={{ color: r.gpaFg }}
                    >
                      {r.gpa}
                    </Text>
                    <GradeBadge text={r.badge} tint={r.tint} />
                  </View>
                </Pressable>
              ))}
            </View>
          )}
          {v.rows.length === 0 ? (
            <View className="items-center gap-1.5 px-6 py-10">
              <Text weight="semibold" className="text-center text-base">
                {q ? `No student matches “${q}”` : 'No student here'}
              </Text>
              <Text className="text-center text-sm leading-5 text-slate-500">
                {q ? 'Try another name or a roll number.' : 'Pick another filter to see more.'}
              </Text>
              {q ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => v.setSearch('')}
                  className="mt-2 min-h-11 items-center justify-center rounded-[12px] border border-slate-300 bg-white px-[18px] active:bg-slate-50"
                >
                  <Text weight="semibold" className="text-[15px]">
                    Clear search
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <View className="h-4" />
        </ScrollView>
      ) : null}

      {v.toast ? (
        <View pointerEvents="none" className="absolute inset-x-3 bottom-4">
          <ResultToast toast={v.toast} />
        </View>
      ) : null}

      <ExamSheet v={v} open={sheet === 'exam'} onClose={() => setSheet(null)} />
      <ClassSheet v={v} open={sheet === 'class'} onClose={() => setSheet(null)} />
      <DownloadsSheet v={v} open={sheet === 'downloads'} onClose={() => setSheet(null)} />
      <StudentSheet v={v} />
    </View>
  );
}

const TABS = [
  { key: 'summary', label: 'Summary' },
  { key: 'subjects', label: 'By subject' },
] as const;

/** By subject: the subject chips, then the subject's average, highest, F grades, not entered. */
function SubjectHead({
  v,
  subjectId,
  onPick,
}: {
  v: ResultsV;
  subjectId: number;
  onPick: (id: number) => void;
}) {
  const sub = v.subjects.find((x) => x.id === subjectId)!;
  const st = subjectStats(v.students, sub.id);
  const stats = [
    { v: st.avg === null ? '—' : String(st.avg), l: 'Average', fg: INK },
    { v: st.highest === null ? '—' : String(st.highest), l: 'Highest', fg: '#047857' },
    { v: String(st.fails), l: 'F grades', fg: st.fails ? '#c10007' : '#94a3b8' },
    ...(st.missing ? [{ v: String(st.missing), l: 'Not entered', fg: '#973c00' }] : []),
  ];
  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="flex-grow-0"
        contentContainerClassName="gap-1.5 px-3 pt-2.5"
        accessibilityLabel="Subject"
      >
        {v.subjects.map((x) => {
          const on = x.id === sub.id;
          return (
            <Pressable
              key={x.id}
              testID={`results-subject-${x.id}`}
              accessibilityRole="button"
              accessibilityLabel={x.name}
              accessibilityState={{ selected: on }}
              onPress={() => onPick(x.id)}
              className={cn(
                'min-h-10 shrink-0 items-center justify-center rounded-[12px] border px-3.5',
                on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
              )}
            >
              <Text
                weight="semibold"
                className={cn('text-sm', on ? 'text-white' : 'text-slate-900')}
              >
                {shortColumn(x.name)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View
        accessibilityLabel={sub.name}
        className="mx-3 mt-2.5 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
      >
        <View className="gap-px px-3 pb-2 pt-2.5">
          <Text weight="semibold" className="text-base leading-[21px]">
            {sub.name}
          </Text>
          <Text className="text-[13px] leading-[18px] text-slate-500">Out of {sub.full}</Text>
        </View>
        <View className="flex-row border-t border-slate-100">
          {stats.map((x) => (
            <View key={x.l} className="min-w-0 flex-1 border-r border-slate-100 px-2.5 py-2">
              <Text
                weight="semibold"
                tabular
                className="text-[17px] leading-[22px]"
                style={{ color: x.fg }}
              >
                {x.v}
              </Text>
              <Text numberOfLines={1} className="text-xs leading-4 text-slate-500">
                {x.l}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </>
  );
}

/** By subject: each student's mark in the subject, with a bar against the full marks. */
function SubjectList({ v, subjectId, merit }: { v: ResultsV; subjectId: number; merit: boolean }) {
  const sub = v.subjects.find((x) => x.id === subjectId)!;
  const rows = subjectMarkRows(v.shown, v.students, sub, merit ? 'merit' : 'roll');
  const note = notTakingNote(subjectStats(v.students, sub.id).notTaking, sub.name);
  return (
    <>
      <View accessibilityRole="list" accessibilityLabel={`${sub.name} marks`} className="px-3">
        {rows.map((r) => (
          <Pressable
            key={r.id}
            testID={`results-subject-row-${r.roll}`}
            accessibilityRole="button"
            accessibilityLabel={r.label}
            onPress={() => v.openStudent(r.id)}
            className="min-h-16 flex-row items-center gap-2.5 border-b border-slate-100 px-0.5 py-2 active:bg-slate-50"
          >
            <Text
              weight="semibold"
              tabular
              className="text-center text-sm text-slate-500"
              style={{ width: merit ? 40 : 28 }}
            >
              {r.lead}
            </Text>
            <View className="min-w-0 flex-1 gap-1.5">
              <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-5">
                {r.name}
              </Text>
              <View
                className="h-1.5 overflow-hidden rounded-full"
                style={{ backgroundColor: r.track }}
              >
                <View
                  className="h-1.5 rounded-full"
                  style={{ width: `${Math.round(r.ratio * 100)}%`, backgroundColor: r.bar }}
                />
              </View>
            </View>
            <View className="w-16 items-end gap-[3px]">
              <Text weight="bold" tabular className="text-base leading-5" style={{ color: r.fg }}>
                {r.mark}
              </Text>
              <GradeBadge text={r.badge} tint={r.tint} />
            </View>
          </Pressable>
        ))}
      </View>
      {note ? (
        <Text className="px-3.5 pt-3 text-[13px] leading-[18px] text-slate-500">{note}</Text>
      ) : null}
    </>
  );
}

/** "Failed 3" in red, "Missing marks 2" in amber; dark when on. */
function Chip({ chip, on, onPress }: { chip: ResultChip; on: boolean; onPress: () => void }) {
  const tone =
    chip.tone === 'red'
      ? { off: '#ffa2a2', fg: '#c10007', on: '#c10007' }
      : chip.tone === 'amber'
        ? { off: '#fdc700', fg: '#973c00', on: '#973c00' }
        : { off: '#cbd5e1', fg: INK, on: INK };
  const fg = on ? '#ffffff' : tone.fg;
  return (
    <Pressable
      testID={`results-chip-${chip.key}`}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className="min-h-10 shrink-0 flex-row items-center gap-1.5 rounded-[12px] border px-3.5"
      style={{ borderColor: on ? tone.on : tone.off, backgroundColor: on ? tone.on : '#ffffff' }}
    >
      <Text weight="semibold" className="text-sm" style={{ color: fg }}>
        {chip.label}
      </Text>
      <Text weight="medium" tabular className="text-sm" style={{ color: fg, opacity: 0.8 }}>
        {chip.count.toLocaleString('en-US')}
      </Text>
    </Pressable>
  );
}

function Skeleton() {
  const widths = ['62%', '48%', '70%', '55%', '66%', '44%'] as const;
  return (
    <View aria-busy accessibilityLabel="Loading results" className="flex-1 gap-2.5 px-3 py-2.5">
      <View className="h-[112px] rounded-[12px] bg-slate-100" />
      <View className="h-11 rounded-[12px] bg-slate-100" />
      <View className="flex-row gap-1.5">
        <View className="h-10 w-[70px] rounded-[12px] bg-slate-100" />
        <View className="h-10 w-24 rounded-[12px] bg-slate-100" />
        <View className="h-10 w-[84px] rounded-[12px] bg-slate-100" />
      </View>
      {widths.map((w, i) => (
        <View key={i} className="h-[60px] flex-row items-center gap-2.5 border-b border-slate-100">
          <View className="h-3.5 w-7 rounded-[6px] bg-slate-100" />
          <View className="flex-1 gap-1.5">
            <View className="h-3.5 rounded-[6px] bg-slate-200" style={{ width: w }} />
            <View className="h-2.5 w-[130px] rounded-[6px] bg-slate-100" />
          </View>
          <View className="h-[30px] w-10 rounded-[8px] bg-slate-100" />
        </View>
      ))}
    </View>
  );
}

/* ----------------------------------------------------------------- sheets */

function ExamSheet({ v, open, onClose }: { v: ResultsV; open: boolean; onClose: () => void }) {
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
      testID="results-exam-sheet"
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
              className="min-h-16 flex-row items-center gap-3 border-b border-slate-100 px-0.5 py-2"
              style={{ opacity: view.off && !on ? 0.6 : 1 }}
            >
              <View
                className="h-[22px] w-[22px] rounded-full bg-white"
                style={{ borderWidth: on ? 7 : 2, borderColor: on ? INK : '#94a3b8' }}
              />
              <View className="min-w-0 flex-1 gap-0.5">
                <Text weight="semibold" className="text-[15px] leading-5">
                  {view.name}
                </Text>
                <Text className="text-[13px] leading-[18px] text-slate-500">{view.note}</Text>
              </View>
              <View
                className="rounded-full px-2 py-px"
                style={{ backgroundColor: BADGE[view.badge.tone].bg }}
              >
                <Text
                  weight="semibold"
                  className="text-xs leading-5"
                  style={{ color: BADGE[view.badge.tone].fg }}
                >
                  {view.badge.text}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </ListSheet>
  );
}

export function GroupChips({
  v,
  onPicked,
  height = 40,
}: {
  v: ResultsV;
  onPicked?: () => void;
  height?: number;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Group"
      className="flex-row flex-wrap gap-1.5"
    >
      {['', ...v.groups].map((g) => {
        const on = v.group === g;
        return (
          <Pressable
            key={g || 'all'}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => {
              v.setGroup(g);
              onPicked?.();
            }}
            className={cn(
              'items-center justify-center rounded-[12px] border px-3.5',
              on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white',
            )}
            style={{ minHeight: height }}
          >
            <Text weight="semibold" className={cn('text-sm', on ? 'text-white' : 'text-slate-900')}>
              {g || 'All groups'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ClassSheet({ v, open, onClose }: { v: ResultsV; open: boolean; onClose: () => void }) {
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
      testID="results-class-sheet"
    >
      {v.classRows.map((c) => (
        <View
          key={c.cls}
          className="min-h-[60px] flex-row items-center gap-2.5 border-b border-slate-100 py-2"
        >
          <View className="min-w-0 flex-1">
            <Text weight="semibold" className="text-[15px] leading-5">
              {c.label}
            </Text>
            <Text className="text-xs leading-4 text-slate-500">{c.note}</Text>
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
                    'min-h-11 min-w-11 items-center justify-center rounded-[12px] border px-2.5',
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
      {v.groups.length ? (
        <>
          <Text weight="semibold" className="pb-2 pt-3.5 text-sm leading-[19px]">
            Group
          </Text>
          <GroupChips v={v} onPicked={onClose} />
        </>
      ) : null}
    </ListSheet>
  );
}

const DOWNLOAD_ICON = { sheet: SheetIcon, bundle: FileText };

function DownloadsSheet({ v, open, onClose }: { v: ResultsV; open: boolean; onClose: () => void }) {
  return (
    <ListSheet
      open={open}
      onClose={onClose}
      title={v.downloadTitle}
      subtitle="PDFs open in a new tab, ready to print or share."
      testID="results-downloads-sheet"
    >
      {v.downloads.map((d) => (
        <Pressable
          key={d.key}
          testID={`results-download-${d.key}`}
          accessibilityRole="button"
          onPress={() => {
            onClose();
            d.onPress();
          }}
          className="min-h-16 flex-row items-center gap-3.5 border-b border-slate-100 py-2 active:bg-slate-50"
        >
          <View className="h-10 w-10 items-center justify-center rounded-[12px] bg-slate-100">
            <Icon icon={DOWNLOAD_ICON[d.key]} size={20} rawColor={INK} />
          </View>
          <View className="min-w-0 flex-1">
            <Text weight="semibold" className="text-[15px] leading-5">
              {d.label}
            </Text>
            <Text className="text-[13px] leading-[18px] text-slate-500">{d.hint}</Text>
          </View>
        </Pressable>
      ))}
    </ListSheet>
  );
}

function StudentSheet({ v }: { v: ResultsV }) {
  const s = v.student;
  const close = () => v.openStudent(null);
  return (
    <ListSheet
      open={s !== null}
      onClose={close}
      testID="results-student-sheet"
      header={
        s ? (
          <View className="gap-1">
            <Text weight="semibold" accessibilityRole="header" className="text-xl leading-[26px]">
              {s.name}
            </Text>
            <Text className="text-sm leading-[19px] text-slate-600">{s.meta}</Text>
            {s.tabs ? (
              <Segment
                label="Show"
                items={s.tabs}
                value={s.tab}
                onChange={s.setTab}
                className="mt-2"
              />
            ) : null}
            <View className="mt-2">
              <StatGrid s={s} />
            </View>
            {s.note ? <NoteBox note={s.note} className="mt-2" /> : null}
          </View>
        ) : null
      }
      footer={s ? <StudentButtons s={s} onClose={close} height={52} grow /> : null}
    >
      {s ? s.loading || s.error ? <StudentWait s={s} /> : <SubjectLines lines={s.lines} /> : null}
    </ListSheet>
  );
}
