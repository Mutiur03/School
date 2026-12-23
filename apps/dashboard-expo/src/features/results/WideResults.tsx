/**
 * Results on tablets and laptops (mockup rows "Laptop", "Tablet landscape", "Tablet portrait"):
 * title with Exam, Class and Download buttons, the status banner, seven tiles (the first four
 * filter the list), search with "By roll / By merit" and "Summary / Marks by subject", then the
 * table. Wide laptops add a panel on the right with the class at a glance (or the student that is
 * open); tablets show a student in a dialog.
 */
import { useEffect, useRef, useState } from 'react';
import { PageWidth, usePagePad } from '@/components/layout/PageWidth';
import {
  ActivityIndicator,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView as RNScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Icon } from '@/components/ui/Icon';
import {
  ArrowDown,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  EyeOff,
  FileText,
  Sheet as SheetIcon,
  XIcon,
} from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { MarksSearch, PickerButton, StateMessage } from '@/features/marks/parts';
import { YearChips } from '@/features/marks/PhoneMarks';
import { PopoverCard, usePopover } from '@/features/students/list/Popover';
import { cn } from '@/lib/utils';
import type { ResultsV, StudentResultView } from './ClassResultsScreen';
import {
  GradeBadge,
  NoteBox,
  PRIMARY_ICON,
  ResultToast,
  Segment,
  StatGrid,
  StatusTile,
  statusTone,
  StudentButtons,
  StudentWait,
  SubjectLines,
} from './parts';
import { YearGenProgress } from './MarksheetGenPanel';
import { GroupChips } from './PhoneResults';
import {
  bySubject,
  gradeTint,
  INK,
  MUTED,
  ordinal,
  RED,
  type ResultFilter,
  type ResultRowView,
  shortColumn,
  SORTED_BG,
  subjectCell,
  subjectRanks,
  subjectRowEnd,
  subjectStats,
} from './view';

const BADGE = {
  green: { bg: '#ecfdf5', fg: '#047857' },
  grey: { bg: '#f1f5f9', fg: '#475569' },
} as const;

const SORTS = [
  { key: 'roll', label: 'By roll' },
  { key: 'merit', label: 'By merit' },
] as const;

const VIEWS = [
  { key: 'summary', label: 'Summary' },
  { key: 'subjects', label: 'Marks by subject' },
] as const;

const DOWNLOAD_ICON = { sheet: SheetIcon, bundle: FileText };

const BAR: Record<string, string> = { F: '#fb2c36', D: '#f59e0b' };

export function WideResults({ v }: { v: ResultsV }) {
  const { width, height } = useWindowDimensions();
  const panel = width >= 1300;
  const pad = usePagePad();
  const narrow = width < 1000;
  const [view, setView] = useState<'summary' | 'subjects'>('summary');
  /** Marks by subject: the subject the class is ranked by (its id), or the usual order. */
  const [subSortId, setSubSort] = useState<number | null>(null);
  const subSort = view === 'subjects' ? (v.subjects.find((x) => x.id === subSortId) ?? null) : null;
  const examPop = usePopover();
  const classPop = usePopover();
  const dlPop = usePopover();

  // "Pick an exam" in a message opens the exam list.
  useEffect(() => {
    if (v.examPickSignal) examPop.open();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when asked
  }, [v.examPickSignal]);

  const showList = !v.loading && !v.message;
  const st = v.wideStatus;

  const subtitle = [
    v.exam ? `${v.exam.exam_name} ${v.year}` : '',
    v.classShort ? `Class ${v.classShort}${v.group ? ` · ${v.group}` : ''}` : '',
    showList ? `${v.counts.all.toLocaleString('en-US')} students` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View className="flex-1 bg-slate-50">
      <PageWidth inset={pad} full className="flex-1">
        {/* Title and pickers */}
        <View
          className="z-10 flex-row flex-wrap items-end gap-x-4 gap-y-3 pb-3 pt-5"
          style={{ paddingHorizontal: pad }}
        >
          <View className="min-w-[240px] flex-1">
            <Text weight="bold" accessibilityRole="header" className="text-[26px] leading-8">
              Results
            </Text>
            {subtitle ? <Text className="text-sm leading-5 text-slate-500">{subtitle}</Text> : null}
          </View>
          <View className="flex-row items-center gap-2">
            {v.noPickers ? null : (
              <>
                <PickerButton
                  ref={examPop.ref}
                  className="w-[200px]"
                  label="Exam"
                  value={v.exam ? `${v.exam.exam_name} ${v.year}` : 'Pick'}
                  onPress={examPop.toggle}
                  testID="results-exam"
                />
                <PickerButton
                  ref={classPop.ref}
                  className="w-[180px]"
                  label="Class"
                  value={v.classShort ? `${v.classShort}${v.group ? ` · ${v.group}` : ''}` : 'Pick'}
                  onPress={classPop.toggle}
                  disabled={!v.exam}
                  testID="results-class"
                />
              </>
            )}
            {showList && v.downloads.length ? (
              <Pressable
                ref={dlPop.ref}
                testID="results-downloads"
                accessibilityRole="button"
                accessibilityLabel="Download"
                accessibilityState={{ expanded: dlPop.isOpen }}
                onPress={dlPop.toggle}
                className="min-h-[52px] flex-row items-center gap-2 rounded-[12px] border border-slate-300 bg-white px-3.5 hover:bg-slate-50"
              >
                <Icon icon={Download} size={18} rawColor={INK} />
                <Text weight="semibold" className="text-[15px]">
                  {narrow ? 'PDF' : 'Download'}
                </Text>
                <Icon icon={ChevronDown} size={16} rawColor={MUTED} />
              </Pressable>
            ) : null}
          </View>
        </View>

        <View className="flex-1 flex-row gap-4 pb-4" style={{ paddingHorizontal: pad }}>
          <View className="min-w-0 flex-1 gap-2.5">
            {v.loading ? (
              <Skeleton />
            ) : v.message ? (
              <View className="flex-1 rounded-[12px] border border-slate-200 bg-white">
                <StateMessage msg={v.message} testID="results-message" />
              </View>
            ) : (
              <>
                {st ? (
                  <View
                    testID="results-status"
                    accessibilityLabel="Result status"
                    className="flex-row flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[12px] border px-3 py-2.5"
                    style={{ borderColor: statusTone(st).bd, backgroundColor: statusTone(st).bg }}
                  >
                    <StatusTile s={st} />
                    <View
                      className="min-w-0"
                      style={{ flexGrow: 1, flexShrink: 1, flexBasis: 260 }}
                    >
                      <Text weight="semibold" className="text-[15px] leading-5">
                        {st.title}
                      </Text>
                      <Text className="text-[13px] leading-[18px] text-slate-600">{st.text}</Text>
                    </View>
                    {v.genBar ? (
                      <View accessibilityRole="progressbar" className="w-[240px] gap-[5px]">
                        <View className="flex-row">
                          <Text className="flex-1 text-[13px] leading-[18px] text-slate-600">
                            {v.genBar.label}
                          </Text>
                          <Text weight="semibold" tabular className="text-[13px] leading-[18px]">
                            {v.genBar.count}
                          </Text>
                        </View>
                        <View className="h-1.5 overflow-hidden rounded-full bg-[#d0fae5]">
                          <View
                            className="h-1.5 bg-[#059669]"
                            style={{ width: `${Math.round(v.genBar.ratio * 100)}%` }}
                          />
                        </View>
                      </View>
                    ) : null}
                    {st.button ? (
                      <Pressable
                        testID={
                          st.button === 'publish' ? 'results-publish-open' : 'results-hide-open'
                        }
                        accessibilityRole="button"
                        onPress={st.button === 'publish' ? v.publish : v.hide}
                        className={cn(
                          'min-h-11 flex-row items-center gap-2 rounded-[12px] px-4 active:opacity-80',
                          st.button === 'publish'
                            ? 'bg-slate-900'
                            : 'border border-slate-300 bg-white hover:bg-slate-50',
                        )}
                      >
                        <Icon
                          icon={st.button === 'publish' ? Check : EyeOff}
                          size={16}
                          rawColor={st.button === 'publish' ? '#ffffff' : INK}
                        />
                        <Text
                          weight="semibold"
                          className={cn(
                            'text-sm',
                            st.button === 'publish' ? 'text-white' : 'text-slate-900',
                          )}
                        >
                          {st.button === 'publish' ? 'Publish results' : 'Hide results'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
                <YearGenProgress year={v.year} />

                <Tiles v={v} />

                <View className="flex-row items-center gap-2">
                  <View className="shrink flex-row" style={{ width: narrow ? 240 : 300 }}>
                    <MarksSearch value={v.search} onChange={v.setSearch} height={44} />
                  </View>
                  <Segment
                    label="Sort"
                    items={SORTS}
                    value={subSort ? null : v.sort}
                    onChange={(k) => {
                      setSubSort(null);
                      v.setSort(k);
                    }}
                    height={38}
                    className="w-[200px] gap-0.5 bg-slate-200 p-[3px]"
                  />
                  {subSort ? (
                    <View className="min-h-[38px] shrink flex-row items-center gap-1.5 rounded-[12px] bg-[#eff6ff] pl-3 pr-1">
                      <Text
                        weight="semibold"
                        numberOfLines={1}
                        className="shrink text-sm text-[#1d4ed8]"
                      >
                        {subSort.name}, highest first
                      </Text>
                      <Pressable
                        testID="results-subject-sort-clear"
                        accessibilityRole="button"
                        accessibilityLabel={`Stop ranking by ${subSort.name}`}
                        onPress={() => setSubSort(null)}
                        className="h-8 w-8 items-center justify-center rounded-[8px] hover:bg-[#dbeafe]"
                      >
                        <Icon icon={XIcon} size={16} rawColor="#1d4ed8" />
                      </Pressable>
                    </View>
                  ) : null}
                  <View className="flex-1" />
                  <Segment
                    label="View"
                    items={VIEWS}
                    value={view}
                    onChange={setView}
                    height={38}
                    className="w-[270px] gap-0.5 bg-slate-200 p-[3px]"
                  />
                </View>

                <View className="flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white">
                  {v.rows.length === 0 ? (
                    <NoMatch v={v} />
                  ) : view === 'summary' ? (
                    <SummaryTable v={v} panel={panel} narrow={narrow} />
                  ) : (
                    <SubjectsTable
                      v={v}
                      panel={panel}
                      sortId={subSort?.id ?? null}
                      onSort={(id) => setSubSort((cur) => (cur === id ? null : id))}
                    />
                  )}
                </View>
                {view === 'subjects' && v.rows.length ? (
                  <View className="flex-row flex-wrap gap-x-4 gap-y-1">
                    <Text className="text-[13px] leading-[18px] text-slate-500">
                      <Text weight="semibold" className="text-[13px] text-[#c10007]">
                        Red
                      </Text>{' '}
                      is an F
                    </Text>
                    <Text className="text-[13px] leading-[18px] text-slate-500">
                      <Text weight="semibold" className="text-[13px] text-[#973c00]">
                        —
                      </Text>{' '}
                      not entered yet
                    </Text>
                    <Text className="text-[13px] leading-[18px] text-slate-500">
                      · not taken by this group
                    </Text>
                    <Text className="text-[13px] leading-[18px] text-slate-500">
                      Click a subject to rank the class by it
                    </Text>
                  </View>
                ) : null}
              </>
            )}
            {v.toast ? (
              <View pointerEvents="none" className="absolute inset-x-0 bottom-3 items-center">
                <View className="w-[460px] max-w-full">
                  <ResultToast toast={v.toast} />
                </View>
              </View>
            ) : null}
          </View>

          {panel && showList ? (
            <View className="w-[340px] overflow-hidden rounded-[12px] border border-slate-200 bg-white">
              {v.student ? (
                <StudentPanel s={v.student} onClose={() => v.openStudent(null)} />
              ) : (
                <Glance v={v} />
              )}
            </View>
          ) : null}
        </View>

        {/* Popovers */}
        <PopoverCard
          pop={examPop}
          width={380}
          align="right"
          label="Exams"
          testID="results-exam-pop"
        >
          <ExamPicker v={v} onDone={examPop.close} />
        </PopoverCard>
        <PopoverCard
          pop={classPop}
          width={350}
          align="right"
          label="Classes"
          testID="results-class-pop"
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
            {v.groups.length ? (
              <>
                <Text className="pb-1.5 pt-2.5 text-xs leading-4 text-slate-500">Group</Text>
                <GroupChips v={v} onPicked={classPop.close} height={36} />
              </>
            ) : null}
          </ScrollView>
        </PopoverCard>
        <PopoverCard
          pop={dlPop}
          width={340}
          align="right"
          role="menu"
          label="Downloads"
          testID="results-downloads-menu"
        >
          <View className="p-1.5">
            {v.downloads.map((d) => (
              <Pressable
                key={d.key}
                testID={`results-download-${d.key}`}
                accessibilityRole="menuitem"
                onPress={() => {
                  dlPop.close();
                  d.onPress();
                }}
                className="min-h-14 flex-row items-center gap-3 rounded-[8px] px-2.5 py-1.5 hover:bg-slate-50"
              >
                <View className="h-9 w-9 items-center justify-center rounded-[10px] bg-slate-100">
                  <Icon icon={DOWNLOAD_ICON[d.key]} size={18} rawColor={INK} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text weight="semibold" className="text-sm">
                    {d.label}
                  </Text>
                  <Text className="text-xs leading-4 text-slate-500">{d.hint}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </PopoverCard>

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
              {v.student ? (
                <View
                  accessibilityViewIsModal
                  testID="results-student-dialog"
                  className="w-full overflow-hidden rounded-[16px] bg-white"
                  style={{
                    maxWidth: narrow ? 640 : 680,
                    maxHeight: height - 80,
                    boxShadow: '0 24px 48px -12px rgba(2, 6, 23, 0.4)',
                  }}
                >
                  <StudentDialog s={v.student} onClose={() => v.openStudent(null)} />
                </View>
              ) : null}
            </View>
          </AnimatedModal>
        )}
      </PageWidth>
    </View>
  );
}

/* ------------------------------------------------------------------ tiles */

function Tiles({ v }: { v: ResultsV }) {
  const c = v.counts;
  const tile = (key: ResultFilter, label: string, n: number, tone?: 'red' | 'amber') => {
    const on = v.filter === key;
    const onBg = tone === 'red' ? '#c10007' : tone === 'amber' ? '#973c00' : INK;
    const bd = on ? onBg : tone === 'red' ? '#ffc9c9' : tone === 'amber' ? '#fee685' : '#e2e8f0';
    const fg = on ? '#ffffff' : tone === 'red' ? '#c10007' : tone === 'amber' ? '#973c00' : INK;
    return (
      <Pressable
        key={key}
        testID={`results-tile-${key}`}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${n}`}
        accessibilityState={{ selected: on }}
        onPress={() => v.setFilter(key)}
        className="min-h-16 justify-center rounded-[12px] border px-3 py-2"
        style={{
          flexGrow: 1,
          flexBasis: 0,
          minWidth: 92,
          borderColor: bd,
          backgroundColor: on ? onBg : '#ffffff',
        }}
      >
        <Text weight="bold" tabular className="text-xl leading-[26px]" style={{ color: fg }}>
          {n.toLocaleString('en-US')}
        </Text>
        <Text
          numberOfLines={1}
          className="text-xs leading-4"
          style={{ color: on ? '#e2e8f0' : MUTED }}
        >
          {label}
        </Text>
      </Pressable>
    );
  };
  const info = (value: string, label: string) => (
    <View
      key={label}
      accessibilityLabel={`${label}: ${value}`}
      className="min-h-16 justify-center rounded-[12px] border border-transparent bg-[#eef2f6] px-3 py-2"
      style={{ flexGrow: 1, flexBasis: 0, minWidth: 92 }}
    >
      <Text weight="bold" tabular className="text-xl leading-[26px]">
        {value}
      </Text>
      <Text numberOfLines={1} className="text-xs leading-4 text-slate-500">
        {label}
      </Text>
    </View>
  );
  return (
    <View className="flex-row flex-wrap gap-2">
      {tile('all', 'All students', c.all)}
      {tile('passed', 'Passed', c.passed)}
      {tile('failed', 'Failed', c.failed, 'red')}
      {tile('missing', 'Missing marks', c.missing, 'amber')}
      {info(c.rate, 'Pass rate')}
      {info(String(c.five), 'Got GPA 5.00')}
      {info(c.avg, 'Average GPA')}
    </View>
  );
}

/* ----------------------------------------------------------------- tables */

function SummaryTable({ v, panel, narrow }: { v: ResultsV; panel: boolean; narrow: boolean }) {
  const merit = v.sort === 'merit';
  const resW = panel ? 170 : narrow ? 120 : 300;
  const openId = panel ? v.student?.id : undefined;
  const row = (r: ResultRowView) => {
    const on = r.id === openId;
    return (
      <Pressable
        key={r.id}
        testID={`results-row-${r.roll}`}
        accessibilityRole="button"
        accessibilityLabel={`${r.name}, roll ${r.roll}. GPA ${r.gpa}. Open marksheet`}
        accessibilityState={{ selected: on }}
        onPress={() => v.openStudent(r.id)}
        className={cn(
          'min-h-[56px] flex-row items-center border-b border-slate-100',
          on ? 'bg-[#eff6ff]' : 'hover:bg-slate-50',
        )}
      >
        <Cell className="w-[52px] items-end">
          <Text weight="semibold" tabular className="text-sm text-slate-500">
            {r.lead}
          </Text>
        </Cell>
        <Cell className="min-w-0 flex-1">
          <Text weight="semibold" numberOfLines={1} className="text-[15px]">
            {r.name}
          </Text>
          {r.group ? <Text className="text-xs text-slate-500">{r.group}</Text> : null}
        </Cell>
        <Cell className="w-[104px] items-end">
          <Text tabular className="text-sm text-slate-700">
            {r.total}
          </Text>
        </Cell>
        <Cell className="w-16 items-end">
          <Text weight="bold" tabular className="text-[15px]" style={{ color: r.gpaFg }}>
            {r.gpa}
          </Text>
        </Cell>
        <Cell className="w-[104px]">
          <GradeBadge text={r.badge} tint={r.tint} minWidth={36} className="self-start" />
        </Cell>
        <Cell style={{ width: resW }}>
          <Text
            numberOfLines={2}
            className="text-[13px] leading-[18px]"
            style={{ color: r.resultFg }}
          >
            {r.result === 'Passed' ? 'Passed' : r.line}
          </Text>
        </Cell>
        <Cell className="w-[92px] items-end">
          <Text tabular className="text-sm text-slate-500">
            {merit ? String(r.roll) : r.position}
          </Text>
        </Cell>
        <View className="w-8 items-center">
          <Icon icon={ChevronRight} size={16} rawColor="#94a3b8" />
        </View>
      </Pressable>
    );
  };
  return (
    <ScrollView stickyHeaderIndices={[0]}>
      <View className="flex-row items-center border-b border-slate-200 bg-slate-50">
        <Th className="w-[52px] items-end">{merit ? 'Pos' : 'Roll'}</Th>
        <Th className="flex-1">Student</Th>
        <Th className="w-[104px] items-end">Total</Th>
        <Th className="w-16 items-end">GPA</Th>
        <Th className="w-[104px]">Grade</Th>
        <Th style={{ width: resW }}>Result</Th>
        <Th className="w-[92px] items-end">{merit ? 'Roll' : 'Position'}</Th>
        <View className="w-8" />
      </View>
      {v.rows.map(row)}
    </ScrollView>
  );
}

const ROW_H = 48;
const HEAD_H = 52;
const FOOT_H = 34;
const LEAD_W = 52;
const NAME_W = 170;
const SUB_W = 76;
const TOTAL_W = 100;
const GPA_W = 76;

/**
 * Marks by subject: every subject's mark and grade with Total and GPA, the class average,
 * highest and F grades pinned at the bottom. Roll and name stay put while the subjects scroll
 * across; the header and the footer follow the rows. Clicking a subject ranks the class by it.
 */
function SubjectsTable({
  v,
  panel,
  sortId,
  onSort,
}: {
  v: ResultsV;
  panel: boolean;
  sortId: number | null;
  onSort: (id: number) => void;
}) {
  const head = useRef<RNScrollView>(null);
  const body = useRef<RNScrollView>(null);
  const foot = useRef<RNScrollView>(null);
  const x = useRef(0);
  /** Any of the three scrolled across: move the other two (a programmatic move echoes back). */
  const follow =
    (from: 'head' | 'body' | 'foot') => (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const nx = e.nativeEvent.contentOffset.x;
      if (Math.abs(nx - x.current) < 1) return;
      x.current = nx;
      for (const [k, r] of [
        ['head', head],
        ['body', body],
        ['foot', foot],
      ] as const)
        if (k !== from) r.current?.scrollTo({ x: nx, animated: false });
    };

  const list = sortId === null ? v.shown : bySubject(v.shown, sortId);
  const ranks = sortId === null ? null : subjectRanks(v.students, sortId);
  const stats = v.subjects.map((sub) => ({ sub, ...subjectStats(v.students, sub.id) }));
  const openId = panel ? v.student?.id : undefined;
  const rightW = v.subjects.length * SUB_W + TOTAL_W + GPA_W;
  const footBg = (id: number) => (id === sortId ? '#e6efff' : '#f8fafc');
  const foots = [
    {
      label: 'Class average',
      cell: (c: (typeof stats)[number]) => ({
        text: c.avg === null ? '—' : String(c.avg),
        fg: INK,
        bold: false,
      }),
    },
    {
      label: 'Highest',
      cell: (c: (typeof stats)[number]) => ({
        text: c.highest === null ? '—' : String(c.highest),
        fg: '#047857',
        bold: false,
      }),
    },
    {
      label: 'F grades',
      cell: (c: (typeof stats)[number]) => ({
        text: String(c.fails),
        fg: c.fails ? RED : '#94a3b8',
        bold: c.fails > 0,
      }),
    },
  ];
  const scrollProps = {
    horizontal: true,
    scrollEventThrottle: 16,
    showsHorizontalScrollIndicator: false,
  } as const;

  return (
    <View className="flex-1">
      {/* Header */}
      <View className="flex-row border-b border-slate-200 bg-slate-50" style={{ height: HEAD_H }}>
        <View className="flex-row items-end border-r border-slate-200">
          <Th className="items-end" style={{ width: LEAD_W }}>
            {sortId === null ? 'Roll' : 'Rank'}
          </Th>
          <Th style={{ width: NAME_W }}>Student</Th>
        </View>
        <RNScrollView ref={head} {...scrollProps} onScroll={follow('head')} style={{ flex: 1 }}>
          <View className="flex-row items-stretch" style={{ width: rightW }}>
            {v.subjects.map((sub) => {
              const on = sub.id === sortId;
              return (
                <View
                  key={sub.id}
                  className="px-1.5 py-1"
                  style={{ width: SUB_W, backgroundColor: on ? SORTED_BG : undefined }}
                >
                  <Pressable
                    testID={`results-subject-head-${sub.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={
                      on
                        ? `${sub.name}, ranked highest first. Press to go back to roll order`
                        : `Rank the class by ${sub.name}`
                    }
                    onPress={() => onSort(sub.id)}
                    className="flex-1 items-end justify-end gap-px rounded-[8px] px-1 py-0.5 hover:bg-[#eef2f6]"
                  >
                    <View className="flex-row items-center gap-0.5">
                      {on ? <Icon icon={ArrowDown} size={12} rawColor="#1d4ed8" /> : null}
                      <Text
                        weight="bold"
                        numberOfLines={1}
                        className={cn(
                          'text-xs uppercase leading-4 tracking-[0.04em]',
                          on ? 'text-[#1d4ed8]' : 'text-slate-500',
                        )}
                      >
                        {shortColumn(sub.name)}
                      </Text>
                    </View>
                    <Text
                      tabular
                      numberOfLines={1}
                      className="text-[11px] leading-[14px] text-slate-500"
                    >
                      out of {sub.full}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
            <Th className="items-end justify-end" style={{ width: TOTAL_W }}>
              Total
            </Th>
            <Th className="items-end justify-end" style={{ width: GPA_W }}>
              GPA
            </Th>
          </View>
        </RNScrollView>
      </View>

      {/* Rows */}
      <ScrollView className="flex-1">
        <View className="flex-row">
          <View className="border-r border-slate-200 bg-white">
            {list.map((s) => {
              const rank = ranks?.get(s.enrollmentId);
              const on = s.enrollmentId === openId;
              return (
                <Pressable
                  key={s.enrollmentId}
                  testID={`results-subject-row-${s.roll}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${s.name}, roll ${s.roll}. Open marksheet`}
                  accessibilityState={{ selected: on }}
                  onPress={() => v.openStudent(s.enrollmentId)}
                  className={cn(
                    'flex-row items-center border-b border-slate-100',
                    on ? 'bg-[#eff6ff]' : 'hover:bg-slate-50',
                  )}
                  style={{ height: ROW_H }}
                >
                  <Cell className="items-end" style={{ width: LEAD_W }}>
                    <Text weight="semibold" tabular className="text-sm text-slate-500">
                      {ranks ? (rank ? ordinal(rank) : '—') : String(s.roll)}
                    </Text>
                  </Cell>
                  <Cell style={{ width: NAME_W }}>
                    <Text weight="semibold" numberOfLines={1} className="text-sm">
                      {s.name}
                    </Text>
                  </Cell>
                </Pressable>
              );
            })}
          </View>
          <RNScrollView ref={body} {...scrollProps} onScroll={follow('body')} style={{ flex: 1 }}>
            <View style={{ width: rightW }}>
              {list.map((s) => {
                const end = subjectRowEnd(s);
                const on = s.enrollmentId === openId;
                return (
                  <Pressable
                    key={s.enrollmentId}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    onPress={() => v.openStudent(s.enrollmentId)}
                    className={cn(
                      'flex-row items-center border-b border-slate-100',
                      on ? 'bg-[#eff6ff]' : 'hover:bg-slate-50',
                    )}
                    style={{ height: ROW_H }}
                  >
                    {v.subjects.map((sub) => {
                      const c = subjectCell(s, sub.id, sub.id === sortId);
                      return (
                        <View
                          key={sub.id}
                          className="h-full items-end justify-center px-2.5"
                          style={{ width: SUB_W, backgroundColor: c.bg ?? undefined }}
                        >
                          <Text
                            weight={c.bold ? 'bold' : 'medium'}
                            tabular
                            className="text-sm leading-[18px]"
                            style={{ color: c.fg }}
                          >
                            {c.mark}
                          </Text>
                          {c.grade ? (
                            <Text
                              weight="semibold"
                              numberOfLines={1}
                              className="text-[11px] leading-[14px]"
                              style={{ color: c.gradeFg }}
                            >
                              {c.grade}
                            </Text>
                          ) : null}
                        </View>
                      );
                    })}
                    <View className="items-end px-3" style={{ width: TOTAL_W }}>
                      <Text tabular numberOfLines={1} className="text-sm text-slate-600">
                        {end.total}
                      </Text>
                    </View>
                    <View className="items-end px-2.5" style={{ width: GPA_W }}>
                      <Text
                        weight="bold"
                        tabular
                        className="text-sm leading-[18px]"
                        style={{ color: end.gpaFg }}
                      >
                        {end.gpa}
                      </Text>
                      {end.grade ? (
                        <Text
                          weight="semibold"
                          numberOfLines={1}
                          className="text-[11px] leading-[14px]"
                          style={{ color: end.gradeFg }}
                        >
                          {end.grade}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </RNScrollView>
        </View>
      </ScrollView>

      {/* Class average, highest and F grades stay at the bottom. */}
      <View className="flex-row border-t border-slate-200 bg-slate-50">
        <View className="border-r border-slate-200" style={{ width: LEAD_W + NAME_W }}>
          {foots.map((f) => (
            <View key={f.label} className="justify-center px-2.5" style={{ height: FOOT_H }}>
              <Text weight="semibold" className="text-[13px] leading-[18px] text-slate-600">
                {f.label}
              </Text>
            </View>
          ))}
        </View>
        <RNScrollView ref={foot} {...scrollProps} onScroll={follow('foot')} style={{ flex: 1 }}>
          <View style={{ width: rightW }}>
            {foots.map((f) => (
              <View key={f.label} className="flex-row" style={{ height: FOOT_H }}>
                {stats.map((c) => {
                  const cell = f.cell(c);
                  return (
                    <View
                      key={c.sub.id}
                      className="items-end justify-center px-2.5"
                      style={{ width: SUB_W, backgroundColor: footBg(c.sub.id) }}
                    >
                      <Text
                        weight={cell.bold ? 'bold' : 'semibold'}
                        tabular
                        className="text-[13px] leading-[18px]"
                        style={{ color: cell.fg }}
                      >
                        {cell.text}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        </RNScrollView>
      </View>
    </View>
  );
}

function NoMatch({ v }: { v: ResultsV }) {
  const q = v.search.trim();
  return (
    <View className="flex-1 items-center justify-center gap-3 px-6 py-10">
      <Text className="text-center text-[15px] text-slate-600">
        {q ? `No student matches “${q}” in ${v.classShort}.` : 'No student in this view.'}
      </Text>
      {q ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => v.setSearch('')}
          className="min-h-11 items-center justify-center rounded-[12px] border border-slate-300 bg-white px-4 hover:bg-slate-50"
        >
          <Text weight="semibold" className="text-sm">
            Clear search
          </Text>
        </Pressable>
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
    <View className={cn('justify-center px-3 py-2', className)} style={style}>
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

function Skeleton() {
  const widths = ['34%', '28%', '40%', '31%', '36%', '25%', '38%'] as const;
  return (
    <View aria-busy accessibilityLabel="Loading results" className="flex-1 gap-2.5">
      <View className="h-[58px] rounded-[12px] bg-slate-100" />
      <View className="flex-row gap-2">
        {Array.from({ length: 7 }, (_, i) => (
          <View key={i} className="h-16 flex-1 rounded-[12px] bg-slate-100" />
        ))}
      </View>
      <View className="h-11 w-[320px] rounded-[12px] bg-slate-100" />
      <View className="flex-1 rounded-[12px] border border-slate-200 bg-white px-4">
        {widths.map((w, i) => (
          <View key={i} className="h-[52px] flex-row items-center gap-4 border-b border-slate-100">
            <View className="h-3 w-6 rounded-[6px] bg-slate-100" />
            <View className="h-3.5 rounded-[6px] bg-slate-200" style={{ width: w }} />
            <View className="flex-1" />
            <View className="h-3 w-[60px] rounded-[6px] bg-slate-100" />
            <View className="h-3 w-10 rounded-[6px] bg-slate-100" />
          </View>
        ))}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------ the pickers */

function ExamPicker({ v, onDone }: { v: ResultsV; onDone: () => void }) {
  const [year, setYear] = useState(v.year);
  const rows = v.examRowsFor(year);
  return (
    <ScrollView contentContainerClassName="p-2">
      <View className="px-1 pb-2">
        <YearChips years={v.years} year={year} onPick={setYear} />
      </View>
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
            style={{ opacity: view.off && !on ? 0.6 : 1 }}
          >
            <View className="min-w-0 flex-1">
              <Text weight="semibold" className="text-sm">
                {view.name}
              </Text>
              <Text className="text-xs text-slate-500">{view.note}</Text>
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
    </ScrollView>
  );
}

/* ------------------------------------------------------- the laptop panel */

function SectionTitle({ children, first }: { children: string; first?: boolean }) {
  return (
    <Text
      weight="semibold"
      accessibilityRole="header"
      className={cn(
        'text-xs uppercase leading-4 tracking-[0.04em] text-slate-500',
        first ? 'pb-2' : 'pb-1 pt-[18px]',
      )}
    >
      {children}
    </Text>
  );
}

function Glance({ v }: { v: ResultsV }) {
  const g = v.glance;
  return (
    <>
      <View className="border-b border-slate-100 px-4 pb-2.5 pt-3.5">
        <Text weight="semibold" accessibilityRole="header" className="text-base leading-[22px]">
          {v.classShort} at a glance
        </Text>
        <Text className="text-[13px] leading-[18px] text-slate-500">{g.sub}</Text>
      </View>
      <ScrollView contentContainerClassName="px-4 py-3">
        <SectionTitle first>Grades</SectionTitle>
        {g.spread.map((x) => (
          <View
            key={x.grade}
            accessibilityLabel={`${x.grade}: ${x.count}`}
            className="min-h-[30px] flex-row items-center gap-2.5"
          >
            <Text
              weight="bold"
              className="w-[30px] text-[13px]"
              style={{ color: gradeTint(x.grade).fg }}
            >
              {x.grade}
            </Text>
            <View className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <View
                className="h-2.5 rounded-full"
                style={{
                  width: `${Math.round(x.ratio * 100)}%`,
                  backgroundColor: BAR[x.grade] ?? INK,
                }}
              />
            </View>
            <Text weight="semibold" tabular className="w-6 text-right text-[13px]">
              {x.count}
            </Text>
          </View>
        ))}
        {g.failed.length ? (
          <>
            <SectionTitle>Most F grades</SectionTitle>
            {g.failed.map((f) => (
              <View
                key={f.name}
                className="min-h-10 flex-row items-center gap-2.5 border-b border-slate-100"
              >
                <Text className="flex-1 text-sm">{f.name}</Text>
                <Text weight="semibold" tabular className="text-sm" style={{ color: RED }}>
                  {f.text}
                </Text>
              </View>
            ))}
          </>
        ) : null}
        {g.top.length ? (
          <>
            <SectionTitle>Top of the class</SectionTitle>
            {g.top.map((t) => (
              <Pressable
                key={t.id}
                accessibilityRole="button"
                accessibilityLabel={`${ordinal(Number(t.place))}, ${t.name}, GPA ${t.gpa}`}
                onPress={() => v.openStudent(t.id)}
                className="min-h-11 flex-row items-center gap-2.5 border-b border-slate-100 hover:bg-slate-50"
              >
                <Text weight="semibold" className="w-[34px] text-[13px] text-slate-500">
                  {ordinal(Number(t.place))}
                </Text>
                <Text weight="semibold" numberOfLines={1} className="flex-1 text-sm">
                  {t.name}
                </Text>
                <Text weight="bold" tabular className="text-sm">
                  {t.gpa}
                </Text>
              </Pressable>
            ))}
          </>
        ) : null}
        <Text className="pt-3.5 text-[13px] leading-[18px] text-slate-500">
          Click a student to see their marksheet here.
        </Text>
      </ScrollView>
    </>
  );
}

function StudentHead({
  s,
  onClose,
  big,
}: {
  s: StudentResultView;
  onClose: () => void;
  big: boolean;
}) {
  return (
    <View className="gap-[3px]">
      <View className="flex-row items-start gap-1.5">
        <Text
          weight="semibold"
          accessibilityRole="header"
          className={cn('flex-1', big ? 'text-xl leading-[26px]' : 'text-lg leading-6')}
        >
          {s.name}
        </Text>
        <Pressable
          testID="results-student-close"
          accessibilityRole="button"
          accessibilityLabel="Close student"
          onPress={onClose}
          className="h-9 w-9 items-center justify-center rounded-[10px] hover:bg-slate-100"
        >
          <Icon icon={XIcon} size={18} rawColor="#475569" />
        </Pressable>
      </View>
      <Text className="text-[13px] leading-[18px] text-slate-600">{s.meta}</Text>
      {s.tabs ? (
        <Segment
          label="Show"
          items={s.tabs}
          value={s.tab}
          onChange={s.setTab}
          height={34}
          className="mt-2 rounded-[10px] p-[3px]"
        />
      ) : null}
      <View className="mt-2">
        <StatGrid s={s} columns={big ? 4 : 2} />
      </View>
      {s.note ? <NoteBox note={s.note} className="mt-2" /> : null}
    </View>
  );
}

function StudentPanel({ s, onClose }: { s: StudentResultView; onClose: () => void }) {
  const p = s.primary;
  return (
    <View className="flex-1" testID="results-student-panel">
      <View className="border-b border-slate-100 py-3 pl-4 pr-3">
        <StudentHead s={s} onClose={onClose} big={false} />
      </View>
      <ScrollView className="flex-1" contentContainerClassName="px-4">
        {s.loading || s.error ? <StudentWait s={s} /> : <SubjectLines lines={s.lines} compact />}
      </ScrollView>
      {p ? (
        <View className="border-t border-slate-200 px-4 py-3">
          <Pressable
            testID="results-student-primary"
            accessibilityRole="button"
            accessibilityState={{ busy: s.busy }}
            disabled={s.busy}
            onPress={p.onPress}
            className={cn(
              'min-h-11 flex-row items-center justify-center gap-2 rounded-[12px] bg-slate-900 active:opacity-80',
              s.busy && 'opacity-70',
            )}
          >
            {s.busy ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Icon icon={PRIMARY_ICON[p.icon]} size={16} rawColor="#ffffff" />
            )}
            <Text weight="semibold" className="text-sm text-white">
              {p.label}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function StudentDialog({ s, onClose }: { s: StudentResultView; onClose: () => void }) {
  return (
    <>
      <View className="border-b border-slate-100 px-5 pb-3 pt-4">
        <StudentHead s={s} onClose={onClose} big />
      </View>
      <ScrollView className="shrink" contentContainerClassName="px-5">
        {s.loading || s.error ? <StudentWait s={s} /> : <SubjectLines lines={s.lines} />}
      </ScrollView>
      <View className="flex-row justify-end gap-2 border-t border-slate-200 px-5 py-3">
        <StudentButtons s={s} onClose={onClose} height={48} grow={false} />
      </View>
    </>
  );
}
