/**
 * Taking today's attendance on a tablet or laptop (768px and up, beside the sidebar).
 *
 * - A class picker with recent classes, and Today / Month sheet tabs in the header. The month
 *   sheet (MonthSheet) shows saved attendance read only, in place of today's grid.
 * - A grid of student cards: one column on a tablet held upright, more as the screen widens.
 *   The name switches present / absent like a phone row; ✓ and ✕ set it directly.
 * - From 1024px a summary panel sits to the right (counts, who is absent, Review & save);
 *   narrower screens get the counts above the grid and a save bar at the bottom.
 * - On the web from 1024px, the keyboard marks too: arrows move, P present, A absent,
 *   Space switches, Ctrl+Enter reviews.
 * Saving goes through the same review as on phones, shown as a centred dialog.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, View, type ViewStyle } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { CheckCircle2, Send } from '@/components/ui/icons';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useMinWidth } from '@/hooks/useBreakpoint';
import type { AttendanceStatus, AttendanceStudent } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import {
  filterRows,
  markCell,
  markRestPresent,
  offDayView,
  recordedStatus,
  reviewSummary,
  rollCallQueue,
  tapMakesPresent,
  type LocalEdits,
  type OffDay,
  type RowFilter,
} from '../model';
import { MakeUpDayStrip, OffDayCard } from '../OffDayCard';
import { NoticeBanner, type AttendanceNotice } from '../phone/NoticeBanner';
import type { RowTone } from '../phone/PhoneRow';
import { ReviewSheet } from '../phone/ReviewSheet';
import { RollCall } from '../phone/RollCall';
import { SaveBar } from '../phone/SaveBar';
import type { ClassPickerData } from '../ClassPickerParts';
import { ClassPicker } from './ClassPicker';
import { StudentCard } from './StudentCard';
import { useWebKeys } from './useWebKeys';

const STATUS_WORD: Record<AttendanceStatus, string> = {
  present: 'present',
  absent: 'absent',
  'run-awayed': 'ran away',
};
/** Narrowest a student card gets before the grid drops a column. */
const CARD_MIN = 240;
const GAP = 8;

// The summary panel stays in view while the grid scrolls (web only; native scrolls with it).
const stickyRail = (Platform.OS === 'web'
  ? { position: 'sticky', top: 16 }
  : null) as unknown as ViewStyle | null;

export type ViewTab = 'today' | 'month';
const VIEW_SEGMENTS = [
  { value: 'today', label: 'Today', testID: 'att-view-today' },
  { value: 'month', label: 'Month sheet', testID: 'att-view-month' },
] as const;

export function WideAttendance({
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
  smsBalance,
  view,
  onView,
  monthSheet,
  offDay,
}: {
  level: number | null;
  section: string | null;
  dayLabel: string;
  onPickClass: (level: number, section: string) => Promise<boolean>;
  /** Recent classes on this device and today's done marks, for the class picker. */
  picker: ClassPickerData;
  students: readonly AttendanceStudent[];
  saved: Record<string, AttendanceStatus>;
  edits: LocalEdits;
  setEdits: (next: LocalEdits) => void;
  day: number;
  loading: boolean;
  loadError: Error | null;
  onRetryLoad: () => void;
  notice: AttendanceNotice | null;
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
  smsCost: number;
  smsBalance: number | null;
  view: ViewTab;
  onView: (next: ViewTab) => void;
  /** The read-only month sheet, shown in place of today's grid on the Month sheet tab. */
  monthSheet: ReactNode;
  /** Set when today is one of the school's weekly off days. */
  offDay: OffDay | null;
}) {
  const rail = useMinWidth('lg');
  const keys = rail && Platform.OS === 'web';
  const [mode, setMode] = useState<'list' | 'roll'>('list');
  const [filter, setFilter] = useState<RowFilter>('all');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [anyway, setAnyway] = useState(false);
  const offView = offDayView({ offDay, anyway, students, saved, edits, day });
  const [gridWidth, setGridWidth] = useState(0);
  // Keyboard focus; null until an arrow or letter key is used, so mouse users see no ring.
  const [focus, setFocus] = useState<number | null>(null);

  const { label } = useSchoolClasses();
  const sel = level !== null && section !== null ? label(level, section) : null;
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
  const cols = rail
    ? Math.max(1, Math.min(4, Math.floor((gridWidth + GAP) / (CARD_MIN + GAP))))
    : 1;
  const cardWidth =
    cols > 1 && gridWidth > 0 ? Math.floor((gridWidth - GAP * (cols - 1)) / cols) : '100%';
  const canReview = canSave && unsaved > 0;

  const mark = (s: AttendanceStudent, value: 'present' | 'absent') =>
    setEdits(markCell(edits, saved, s.id, day, value));
  const toggle = (s: AttendanceStudent) =>
    mark(s, tapMakesPresent(status(s.id)) ? 'present' : 'absent');
  const markable = (s: AttendanceStudent) => s.available && status(s.id) !== 'run-awayed';

  const pick = async (l: number, sct: string) => {
    if (await onPickClass(l, sct)) {
      setFilter('all');
      setMode('list');
      setFocus(null);
    }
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
  const cardNote = (s: AttendanceStudent) => {
    const key = `${s.id}-${day}`;
    if (!(key in edits))
      return status(s.id) === 'run-awayed' ? 'From the running away check' : undefined;
    const was = saved[key];
    return was ? `Changed from ${STATUS_WORD[was]}, not saved` : undefined;
  };

  const moveTo = (i: number) => {
    const next = Math.max(0, Math.min(rows.length - 1, i));
    setFocus(next);
    const id = rows[next]?.id;
    if (id !== undefined && typeof document !== 'undefined')
      document.getElementById(`att-card-${id}`)?.scrollIntoView({ block: 'nearest' });
  };
  useWebKeys(keys && mode === 'list' && !reviewOpen && !!sel && rows.length > 0, (k) => {
    if (k.ctrl) {
      if (k.key !== 'Enter' || !canReview) return false;
      setReviewOpen(true);
      return true;
    }
    const at = focus ?? 0;
    const s = rows[at];
    switch (k.key) {
      case 'ArrowRight':
        moveTo(focus === null ? 0 : at + 1);
        return true;
      case 'ArrowLeft':
        moveTo(focus === null ? 0 : at - 1);
        return true;
      case 'ArrowDown':
        moveTo(focus === null ? 0 : at + cols);
        return true;
      case 'ArrowUp':
        moveTo(focus === null ? 0 : at - cols);
        return true;
      case 'p':
      case 'P':
      case 'a':
      case 'A':
        if (s && markable(s)) mark(s, k.key.toLowerCase() === 'p' ? 'present' : 'absent');
        moveTo(at + 1);
        return true;
      case ' ':
        if (focus === null) {
          moveTo(0);
          return true;
        }
        if (s && markable(s)) toggle(s);
        return true;
      default:
        return false;
    }
  });

  const tiles = (
    <View className="flex-row gap-2.5">
      {[
        { label: 'Present', value: summary.present, dot: 'bg-emerald-500' },
        { label: 'Absent', value: summary.absent.length, dot: 'bg-red-500' },
        { label: 'Not marked', value: summary.unmarked.length, dot: 'bg-slate-400' },
      ].map((t) => (
        <View
          key={t.label}
          className="border-border bg-card flex-1 rounded-xl border px-3.5 py-2.5"
        >
          <View className="flex-row items-center gap-1.5">
            <View className={cn('h-2 w-2 rounded-full', t.dot)} />
            <Text size="xs" color="mutedForeground">
              {t.label}
            </Text>
          </View>
          <Text size="2xl" weight="semibold" tabular>
            {t.value.toLocaleString()}
          </Text>
        </View>
      ))}
    </View>
  );

  const progress = (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: active || 1, now: marked }}
      className="bg-muted h-2 flex-row overflow-hidden rounded-full"
    >
      <View
        className="h-full bg-emerald-500"
        style={{ width: `${active ? (summary.present / active) * 100 : 0}%` }}
      />
      <View
        className="h-full bg-red-500"
        style={{ width: `${active ? (summary.absent.length / active) * 100 : 0}%` }}
      />
    </View>
  );

  const restCount = summary.unmarked.length;
  const toolbar = (
    <View className="flex-row flex-wrap items-center gap-2">
      <SegmentedControl<'list' | 'roll'>
        size="sm"
        accessibilityLabel="How to mark"
        segments={[
          { value: 'list', label: 'Class view', testID: 'att-mode-list' },
          { value: 'roll', label: 'Roll call', testID: 'att-mode-roll' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'list' ? (
        <>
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
              accessibilityRole="button"
              accessibilityState={{ selected: filter === f }}
              onPress={() => {
                setFilter(f);
                setFocus(null);
              }}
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
          {restCount > 0 ? (
            <Button
              testID="att-mark-all"
              variant="outline"
              icon={CheckCircle2}
              className="ml-auto"
              label={
                restCount === active
                  ? 'Mark everyone present'
                  : `Mark the other ${restCount} present`
              }
              onPress={() => setEdits(markRestPresent(students, edits, saved, day))}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );

  const grid = (
    <View testID="att-grid" onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
      {rows.length ? (
        <View className="flex-row flex-wrap" style={{ gap: GAP }}>
          {rows.map((s, i) => (
            <View key={s.id} nativeID={`att-card-${s.id}`} style={{ width: cardWidth }}>
              <StudentCard
                testID={`att-card-${s.id}`}
                student={s}
                tone={tone(s)}
                note={cardNote(s)}
                changed={`${s.id}-${day}` in edits}
                focused={focus === i}
                onToggle={() => {
                  setFocus(null);
                  toggle(s);
                }}
                onMark={(v) => {
                  setFocus(null);
                  mark(s, v);
                }}
              />
            </View>
          ))}
        </View>
      ) : (
        <Text size="sm" color="mutedForeground" className="py-6 text-center">
          {filter === 'absent' ? 'Nobody is marked absent.' : 'Everyone is marked.'}
        </Text>
      )}
      <Text size="xs" color="mutedForeground" className="pt-3 text-center">
        {keys
          ? 'Click a name to switch, or use ✓ and ✕. Arrow keys, P, A and Space work too.'
          : 'Tap a name to switch, or use ✓ and ✕.'}
      </Text>
    </View>
  );

  const body = !sel ? (
    <EmptyState message="Choose a class to take attendance." />
  ) : loadError && !students.length ? (
    <ErrorState
      title="Couldn't load attendance"
      message={loadError.message}
      onRetry={onRetryLoad}
    />
  ) : loading ? (
    <View className="flex-row flex-wrap gap-2">
      {Array.from({ length: 9 }, (_, i) => (
        <View key={i} className="min-w-[240px] grow basis-0">
          <Skeleton height={60} />
        </View>
      ))}
    </View>
  ) : !students.length ? (
    <EmptyState message="No students in this class." />
  ) : offView === 'off' && offDay ? (
    <OffDayCard
      offDay={offDay}
      onAnyway={() => setAnyway(true)}
      onMonthSheet={() => onView('month')}
      wide
    />
  ) : mode === 'roll' ? (
    <View className="w-full max-w-[520px] self-center">
      <RollCall
        key={`${sel}-${day}`}
        queue={queue}
        saved={saved}
        edits={edits}
        setEdits={setEdits}
        day={day}
        onFinish={() => setMode('list')}
        keys={keys}
        wide
      />
    </View>
  ) : (
    grid
  );

  const ready = !!sel && students.length > 0 && !loading && offView !== 'off';
  const absentNames = summary.absent.map((s) => `${s.roll} ${s.name.split(' ')[0] ?? s.name}`);
  const unmarkedWarn = summary.unmarked.length
    ? `${summary.unmarked.length} not marked will be saved as absent.`
    : null;
  const smsLine =
    smsCost > 0
      ? `About ${smsCost} SMS credits${smsBalance !== null ? ` · balance ${smsBalance}` : ''}${lowBalance ? ' is not enough' : ''}`
      : 'No SMS for this save';

  const summaryRail = (
    <View
      testID="att-summary"
      className="border-border bg-card w-[280px] gap-4 rounded-2xl border p-4 xl:w-[300px]"
      style={stickyRail}
    >
      <Text size="xs" weight="semibold" caps color="mutedForeground">
        {sel ? `${sel} today` : 'Today'}
      </Text>
      <View className="gap-2">
        {[
          { label: 'Present', value: summary.present, dot: 'bg-emerald-500' },
          { label: 'Absent', value: summary.absent.length, dot: 'bg-red-500' },
          { label: 'Not marked', value: summary.unmarked.length, dot: 'bg-slate-400' },
          ...(summary.runAwayed
            ? [{ label: 'Ran away', value: summary.runAwayed, dot: 'bg-amber-500' }]
            : []),
        ].map((t) => (
          <View key={t.label} className="flex-row items-center gap-2">
            <View className={cn('h-2 w-2 rounded-full', t.dot)} />
            <Text size="sm" className="flex-1">
              {t.label}
            </Text>
            <Text size="lg" weight="semibold" tabular>
              {t.value.toLocaleString()}
            </Text>
          </View>
        ))}
      </View>
      {progress}
      <View className="gap-1.5">
        <Text size="sm" weight="semibold">
          Absent so far
        </Text>
        {absentNames.length ? (
          <ScrollView style={{ maxHeight: 160 }} nestedScrollEnabled>
            <View className="flex-row flex-wrap gap-1.5">
              {absentNames.map((n) => (
                <View key={n} className="rounded-full bg-red-50 px-2.5 py-1">
                  <Text size="xs" className="text-red-800">
                    {n}
                  </Text>
                </View>
              ))}
            </View>
          </ScrollView>
        ) : (
          <Text size="sm" color="mutedForeground">
            Nobody yet
          </Text>
        )}
      </View>
      {unmarkedWarn ? (
        <View className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
          <Text size="xs" className="text-amber-900">
            {unmarkedWarn}
          </Text>
        </View>
      ) : null}
      <Text size="xs" color={lowBalance ? 'destructive' : 'mutedForeground'} tabular>
        {smsLine}
      </Text>
      <Button
        testID="att-review-open"
        size="lg"
        icon={Send}
        label={unsaved ? 'Review & save' : 'Nothing new to save'}
        disabled={!canReview}
        onPress={() => setReviewOpen(true)}
      />
      {keys ? (
        <View className="border-border gap-0.5 border-t pt-3">
          <Text size="xs" weight="semibold">
            Keyboard
          </Text>
          <Text size="xs" color="mutedForeground">
            Arrows move · P present · A absent
          </Text>
          <Text size="xs" color="mutedForeground">
            Space switches · Ctrl+Enter reviews
          </Text>
        </View>
      ) : null}
    </View>
  );

  const month = view === 'month';
  const saveBar =
    !rail && ready && !month ? (
      <SaveBar
        testID="att-unsaved"
        title={`${marked} of ${active} marked`}
        detail={
          summary.unmarked.length
            ? `${summary.unmarked.length} not marked will save as absent`
            : unsaved
              ? smsCost > 0
                ? `About ${smsCost} SMS`
                : `${unsaved} unsaved ${unsaved === 1 ? 'change' : 'changes'}`
              : 'Nothing new to save'
        }
        warn={summary.unmarked.length > 0}
        disabled={!canReview}
        onPress={() => setReviewOpen(true)}
      />
    ) : null;

  return (
    <PageLayout
      title="Attendance"
      description={sel ? `${sel} · ${dayLabel}` : dayLabel}
      actions={
        <SegmentedControl<ViewTab>
          accessibilityLabel="Attendance view"
          segments={VIEW_SEGMENTS}
          value={view}
          onChange={onView}
        />
      }
      footer={saveBar}
    >
      <View testID="attendance-wide" className="-mt-4 gap-4">
        <ClassPicker
          level={level}
          section={section}
          picker={picker}
          laptop={keys}
          onPick={(l, s) => void pick(l, s)}
        />
        {month ? (
          sel ? (
            monthSheet
          ) : (
            <EmptyState message="Choose a class to see its month." />
          )
        ) : null}
        {month ? null : (
          <>
            <NoticeBanner
              saving={saving}
              notice={notice}
              showRetry={unsaved > 0}
              canSave={canSave}
              onRetry={onSave}
            />
            <View className="flex-row items-start gap-5">
              <View className="min-w-0 flex-1 gap-3">
                {!rail && ready && mode === 'list' ? (
                  <>
                    {tiles}
                    {progress}
                  </>
                ) : null}
                {ready && offView ? (
                  <MakeUpDayStrip
                    onUndo={offView === 'makeup' ? () => setAnyway(false) : undefined}
                  />
                ) : null}
                {ready ? toolbar : null}
                {body}
              </View>
              {rail && ready ? summaryRail : null}
            </View>
            {/* Room for the save bar. */}
            {!rail ? <View className="h-24" /> : null}
          </>
        )}
      </View>
      <ReviewSheet
        asDialog
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Save today's attendance?"
        subtitle={sel ? `${sel} · ${dayLabel}` : dayLabel}
        tiles={[
          { label: 'Present', value: summary.present, tone: 'present' },
          { label: 'Absent', value: summary.absentAfterSave, tone: 'absent' },
          ...(summary.runAwayed
            ? [{ label: 'Ran away', value: summary.runAwayed, tone: 'ran' as const }]
            : []),
        ]}
        namesLabel="Absent"
        names={[...summary.absent, ...summary.unmarked].map((s) => `${s.roll} ${s.name}`)}
        warning={
          unmarkedWarn
            ? `${summary.unmarked.length} not marked will be saved as absent and their guardians may get an SMS.`
            : null
        }
        smsLine={smsLine}
        smsWarn={lowBalance}
        saving={saving}
        canSave={canReview}
        onConfirm={() => {
          onSave();
          setReviewOpen(false);
        }}
      />
    </PageLayout>
  );
}
