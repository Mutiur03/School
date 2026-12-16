/**
 * Taking today's attendance on a phone (mockup "Attendance · phone"). The class row (class chip,
 * List / Roll call) and today's counts stay put; only the student list scrolls. ⋯ in the navbar
 * opens the running away check, past days (the read-only month sheet) and the PDF export.
 * The save bar appears once something changed, and saving goes through a review sheet so the
 * teacher sees who will be marked absent before guardians are texted.
 */
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { ScrollView } from '@/components/ui/ScrollView';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import type { AttendanceStatus, AttendanceStudent } from '@/lib/api';
import { cn } from '@/lib/utils';
import { linkProps } from '@/navigation/linkProps';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import {
  filterRows,
  markCell,
  markRestPresent,
  offDayView,
  recordedStatus,
  reviewSummary,
  reviewSmsLine,
  rollCallQueue,
  tapMakesPresent,
  type LocalEdits,
  type OffDay,
  type RowFilter,
} from '../model';
import { MakeUpDayStrip, OffDayCard } from '../OffDayCard';
import type { ClassPickerData } from '../ClassPickerParts';
import { ClassChip, ClassSheet } from './ClassChip';
import { NoticeBanner, type AttendanceNotice } from './NoticeBanner';
import { PhoneRow, type RowTone } from './PhoneRow';
import { ReviewSheet } from './ReviewSheet';
import { RollCall } from './RollCall';
import { SaveBar } from './SaveBar';
import { Sheet } from './Sheet';

export type PhoneNotice = AttendanceNotice;

const STATUS_WORD: Record<AttendanceStatus, string> = {
  present: 'present',
  absent: 'absent',
  'run-awayed': 'ran away',
};

export function PhoneAttendance({
  level,
  section,
  dayLabel,
  onPickClass,
  picker,
  students,
  saved,
  edits,
  setEdits,
  day,
  loading,
  loadError,
  onRetryLoad,
  notice,
  saving,
  canSave,
  onSave,
  smsCost,
  smsCount,
  smsBalance,
  onRunningAway,
  runningAwayHref,
  onPastDays,
  onExport,
  exporting,
  onRefresh,
  refreshing,
  offDay,
}: {
  level: number | null;
  section: string | null;
  dayLabel: string;
  onPickClass: (level: number, section: string) => Promise<boolean>;
  /** Recent classes on this phone and today's done marks, for the class sheet. */
  picker: ClassPickerData;
  students: readonly AttendanceStudent[];
  saved: Record<string, AttendanceStatus>;
  edits: LocalEdits;
  setEdits: (next: LocalEdits) => void;
  day: number;
  loading: boolean;
  loadError: Error | null;
  onRetryLoad: () => void;
  notice: PhoneNotice | null;
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
  smsCost: number;
  /** Guardians that would be texted. */
  smsCount: number;
  smsBalance: number | null;
  onRunningAway: () => void;
  runningAwayHref: string;
  onPastDays: () => void;
  onExport: () => void;
  exporting: boolean;
  onRefresh: () => void;
  refreshing: boolean;
  /** Set when today is one of the school's weekly off days. */
  offDay: OffDay | null;
}) {
  const [mode, setMode] = useState<'list' | 'roll'>('list');
  const [filter, setFilter] = useState<RowFilter>('all');
  const [classOpen, setClassOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [anyway, setAnyway] = useState(false);
  const [rollDone, setRollDone] = useState(false);
  const onRollDone = useCallback((d: boolean) => setRollDone(d), []);
  const offView = offDayView({ offDay, anyway, students, saved, edits, day });

  const { label } = useSchoolClasses();
  const sel = level !== null && section !== null ? `${level}|${section}` : null;
  const status = (id: number) => recordedStatus(edits, saved, id, day);
  const summary = useMemo(
    () => reviewSummary(students, edits, saved, day),
    [students, edits, saved, day],
  );
  const active =
    summary.present + summary.runAwayed + summary.absent.length + summary.unmarked.length;
  const marked = active - summary.unmarked.length;
  const unsaved = Object.keys(edits).length;
  const rows = useMemo(
    () => filterRows(students, edits, saved, day, filter),
    [students, edits, saved, day, filter],
  );
  const queue = useMemo(
    () => rollCallQueue(students, edits, saved, day),
    // The queue is fixed while roll call is open; marks don't reorder it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, saved, day, mode],
  );
  const lowBalance = smsCost > 0 && smsBalance !== null && smsBalance < smsCost;

  const tap = (s: AttendanceStudent) =>
    setEdits(
      markCell(edits, saved, s.id, day, tapMakesPresent(status(s.id)) ? 'present' : 'absent'),
    );

  const pick = async (l: number, sct: string) => {
    setClassOpen(false);
    if (await onPickClass(l, sct)) {
      setFilter('all');
      setMode('list');
    }
  };
  const switchMode = (m: 'list' | 'roll') => {
    setRollDone(false);
    setMode(m);
  };

  const tone = (s: AttendanceStudent): RowTone => {
    const st = status(s.id);
    return st === 'present'
      ? 'present'
      : st === 'absent'
        ? 'absent'
        : st === 'run-awayed'
          ? 'ran'
          : 'none';
  };
  const rowNote = (s: AttendanceStudent) => {
    const key = `${s.id}-${day}`;
    if (!(key in edits))
      return status(s.id) === 'run-awayed' ? 'Set from the running away check' : undefined;
    const was = saved[key];
    return was ? `Changed from ${STATUS_WORD[was]}, not saved` : undefined;
  };

  const confirmSave = () => {
    onSave();
    setReviewOpen(false);
  };

  const banner =
    saving || notice ? (
      <View className="mx-3 mt-2.5">
        <NoticeBanner
          saving={saving}
          notice={notice}
          showRetry={unsaved > 0}
          canSave={canSave}
          onRetry={onSave}
        />
      </View>
    ) : null;

  const ready = !!sel && students.length > 0 && !loading && offView !== 'off';

  const classRow = (
    <View className="border-border flex-row items-center gap-2 border-b px-3 py-2.5">
      <ClassChip
        testID="att-class-chip"
        level={level}
        section={section}
        dayLabel={dayLabel}
        onPress={() => setClassOpen(true)}
      />
      {ready ? (
        <SegmentedControl<'list' | 'roll'>
          size="lg"
          accessibilityLabel="How to mark"
          segments={[
            { value: 'list', label: 'List', testID: 'att-mode-list' },
            { value: 'roll', label: 'Roll call', testID: 'att-mode-roll' },
          ]}
          value={mode}
          onChange={switchMode}
        />
      ) : null}
    </View>
  );

  const tiles = (
    <View testID="att-today" className="flex-row gap-2">
      {[
        { label: 'Present', value: summary.present, dot: 'bg-emerald-600' },
        { label: 'Absent', value: summary.absent.length, dot: 'bg-red-600' },
        { label: 'Not marked', value: summary.unmarked.length, dot: 'bg-slate-400' },
      ].map((t) => (
        <View key={t.label} className="border-border bg-card flex-1 rounded-xl border px-3 py-2">
          <View className="flex-row items-center gap-1.5">
            <View className={cn('h-2 w-2 rounded-full', t.dot)} />
            <Text size="xs" color="mutedForeground" numberOfLines={1}>
              {t.label}
            </Text>
          </View>
          <Text weight="semibold" tabular className="text-[22px] leading-7">
            {t.value.toLocaleString()}
          </Text>
        </View>
      ))}
    </View>
  );

  const bar = (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: active || 1, now: marked }}
      className="bg-muted h-1.5 flex-row overflow-hidden rounded-full"
    >
      <View
        className="h-full bg-emerald-600"
        style={{ width: `${active ? (summary.present / active) * 100 : 0}%` }}
      />
      <View
        className="h-full bg-red-600"
        style={{ width: `${active ? (summary.absent.length / active) * 100 : 0}%` }}
      />
    </View>
  );

  const restCount = summary.unmarked.length;
  const markAll =
    restCount > 0 ? (
      <Pressable
        testID="att-mark-all"
        accessibilityRole="button"
        onPress={() => setEdits(markRestPresent(students, edits, saved, day))}
        className="min-h-12 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 active:opacity-70"
      >
        <Text weight="semibold" className="text-emerald-800">
          {restCount === active ? 'Mark everyone present' : `Mark the other ${restCount} present`}
        </Text>
      </Pressable>
    ) : null;

  const chips = (
    <View className="flex-row gap-2" accessibilityRole="tablist">
      {(
        [
          ['all', `All ${students.length}`],
          ['absent', `Absent ${summary.absent.length}`],
          ['unmarked', `Not marked ${summary.unmarked.length}`],
        ] as const
      ).map(([f, label]) => (
        <Pressable
          key={f}
          testID={`att-filter-${f}`}
          accessibilityRole="tab"
          accessibilityState={{ selected: filter === f }}
          onPress={() => setFilter(f)}
          className={cn(
            'h-9 justify-center rounded-full border px-3.5',
            filter === f ? 'border-foreground bg-foreground' : 'border-border bg-card',
          )}
        >
          <Text
            size="sm"
            weight="medium"
            tabular
            className={filter === f ? 'text-background' : undefined}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const refresh = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />;

  // Whatever isn't a class list: a message, an error, skeletons or the off-day card.
  const state = !sel ? (
    <EmptyState message="Choose a class to take attendance." />
  ) : loadError && !students.length ? (
    <ErrorState
      title="Couldn't load attendance"
      message={loadError.message}
      onRetry={onRetryLoad}
    />
  ) : loading ? (
    <View className="gap-2">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} height={56} />
      ))}
    </View>
  ) : !students.length ? (
    <EmptyState message="No students in this class." />
  ) : offView === 'off' && offDay ? (
    <OffDayCard offDay={offDay} onAnyway={() => setAnyway(true)} />
  ) : null;

  const body = state ? (
    <ScrollView className="flex-1" contentContainerClassName="grow p-4" refreshControl={refresh}>
      {state}
    </ScrollView>
  ) : mode === 'roll' ? (
    <RollCall
      key={`${sel}-${day}`}
      queue={queue}
      saved={saved}
      edits={edits}
      setEdits={setEdits}
      day={day}
      onFinish={() => switchMode('list')}
      onDone={onRollDone}
    />
  ) : (
    <>
      <View className="gap-2.5 px-3 pb-2 pt-3">
        {offView ? (
          <MakeUpDayStrip onUndo={offView === 'makeup' ? () => setAnyway(false) : undefined} />
        ) : null}
        {tiles}
        {summary.runAwayed ? (
          <Text size="xs" className="text-amber-700">
            {`${summary.runAwayed} ran away (from the running away check)`}
          </Text>
        ) : null}
        {bar}
        {markAll}
        {chips}
      </View>
      <ScrollView
        testID="att-list"
        className="border-border flex-1 border-t"
        refreshControl={refresh}
      >
        {rows.length ? (
          rows.map((s) => {
            const t = tone(s);
            return (
              <PhoneRow
                key={s.id}
                testID={`att-row-${s.id}`}
                student={s}
                tone={t}
                note={rowNote(s)}
                changed={`${s.id}-${day}` in edits}
                locked={t === 'ran'}
                hint={t === 'present' ? 'Marks absent' : 'Marks present'}
                onPress={() => tap(s)}
              />
            );
          })
        ) : (
          <Text size="sm" color="mutedForeground" className="px-4 py-6 text-center">
            {filter === 'absent' ? 'Nobody is marked absent.' : 'Everyone is marked.'}
          </Text>
        )}
        <Text size="xs" color="mutedForeground" className="px-4 py-4 text-center">
          Tap a student to switch between present and absent.
        </Text>
      </ScrollView>
    </>
  );

  const offline = notice?.offline === true;
  const showSaveBar = ready && unsaved > 0 && !saving && (mode === 'list' || rollDone);
  const saveBar = showSaveBar ? (
    <SaveBar
      docked
      testID="att-unsaved"
      title={`${marked} of ${active} marked`}
      detail={
        offline
          ? 'Not saved yet. Kept on this phone.'
          : summary.unmarked.length
            ? `${summary.unmarked.length} not marked will save as absent`
            : smsCount > 0
              ? `About ${smsCount} SMS to guardians`
              : `${unsaved} unsaved ${unsaved === 1 ? 'change' : 'changes'}`
      }
      warn={offline || summary.unmarked.length > 0}
      disabled={!canSave}
      onPress={() => setReviewOpen(true)}
    />
  ) : null;

  const moreItems = [
    {
      label: 'Running away check',
      hint: 'Mark students who left after the morning',
      onPress: onRunningAway,
      href: runningAwayHref,
      id: 'att-more-running',
    },
    { label: 'Past days', hint: 'This month, read only', onPress: onPastDays, id: 'att-more-past' },
    {
      label: exporting ? 'Preparing PDF…' : 'Export month as PDF',
      hint: 'Saved attendance only',
      onPress: onExport,
      id: 'att-more-export',
    },
  ];

  return (
    <View testID="attendance-phone" className="bg-background flex-1">
      <NavbarSlot
        more={{
          label: 'More attendance actions',
          onPress: () => setMoreOpen(true),
          testID: 'att-more',
        }}
      />
      {classRow}
      {banner}
      {body}
      {saveBar}
      <ClassSheet
        open={classOpen}
        onClose={() => setClassOpen(false)}
        level={level}
        section={section}
        picker={picker}
        onPick={(l, s) => void pick(l, s)}
      />
      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        {moreItems.map((item) => (
          <Pressable
            key={item.id}
            testID={item.id}
            accessibilityRole="button"
            accessibilityHint={item.hint}
            disabled={!sel || (item.id === 'att-more-export' && exporting)}
            {...linkProps(item.href, () => {
              setMoreOpen(false);
              item.onPress();
            })}
            className={cn(
              'min-h-14 justify-center rounded-xl px-2 py-2 active:opacity-70',
              !sel && 'opacity-50',
            )}
          >
            <Text size="base" weight="medium">
              {item.label}
            </Text>
            <Text size="xs" color="mutedForeground">
              {item.hint}
            </Text>
          </Pressable>
        ))}
      </Sheet>
      <ReviewSheet
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Save today’s attendance?"
        subtitle={
          level !== null && section !== null
            ? `${label(level, section)} · ${dayLabel.replace(/^Today, /, '')}`
            : dayLabel
        }
        tiles={[
          { label: 'Present', value: summary.present, tone: 'present' },
          { label: 'Absent', value: summary.absentAfterSave, tone: 'absent' },
          ...(summary.runAwayed
            ? [{ label: 'Ran away', value: summary.runAwayed, tone: 'ran' as const }]
            : []),
        ]}
        namesLabel="Absent"
        names={[...summary.absent, ...summary.unmarked].map((s) => `${s.roll} · ${s.name}`)}
        warning={
          summary.unmarked.length
            ? `${summary.unmarked.length} not marked will be saved as absent.`
            : null
        }
        smsLine={reviewSmsLine(smsCount, smsCost, smsBalance)}
        smsWarn={lowBalance}
        saving={saving}
        canSave={canSave && unsaved > 0}
        onConfirm={confirmSave}
      />
    </View>
  );
}
