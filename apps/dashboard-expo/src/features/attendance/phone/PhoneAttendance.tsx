/**
 * Taking today's attendance on a phone. One screen: class chip, List / Roll call switch,
 * today's counts, "Mark everyone present", filter chips, and a whole-row tap list. Saving goes
 * through a review sheet so the teacher sees who will be marked absent before the SMS goes out.
 * Past days and the PDF export stay on the full layout ("Past days & export").
 */
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Ellipsis,
  FileText,
  Footprints,
  Loader2,
  WifiOff,
} from '@/components/ui/icons';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import type { AttendanceStatus, AttendanceStudent } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  filterRows,
  markCell,
  markRestPresent,
  recordedStatus,
  reviewSummary,
  rollCallQueue,
  tapMakesPresent,
  type LocalEdits,
  type RowFilter,
} from '../model';
import { ClassChip, ClassSheet } from './ClassChip';
import { PhoneRow, type RowTone } from './PhoneRow';
import { ReviewSheet } from './ReviewSheet';
import { RollCall } from './RollCall';
import { SaveBar } from './SaveBar';
import { Sheet } from './Sheet';

export type PhoneNotice = { tone: 'ok' | 'warn' | 'error'; text: string; offline?: boolean };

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
  onRunningAway,
  onPastDays,
  onExport,
  exporting,
  onRefresh,
  refreshing,
}: {
  level: number | null;
  section: string | null;
  dayLabel: string;
  onPickClass: (level: number, section: string) => Promise<boolean>;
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
  smsBalance: number | null;
  onRunningAway: () => void;
  onPastDays: () => void;
  onExport: () => void;
  exporting: boolean;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const [mode, setMode] = useState<'list' | 'roll'>('list');
  const [filter, setFilter] = useState<RowFilter>('all');
  const [classOpen, setClassOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  const sel = level && section ? `${level}${section}` : null;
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
    return was ? `Changed from ${STATUS_WORD[was]}, not saved` : 'Not saved yet';
  };

  const confirmSave = () => {
    onSave();
    setReviewOpen(false);
  };

  const banner = saving ? (
    <View className="flex-row items-center gap-2.5 rounded-xl bg-slate-100 px-3.5 py-3">
      <Icon icon={Loader2} size={18} color="mutedForeground" />
      <Text size="sm">Saving and sending SMS…</Text>
    </View>
  ) : notice ? (
    <View
      testID="att-notice"
      accessibilityLiveRegion="polite"
      className={cn(
        'flex-row items-center gap-2.5 rounded-xl border px-3.5 py-3',
        notice.tone === 'ok' && 'border-emerald-200 bg-emerald-50',
        notice.tone === 'warn' && 'border-amber-200 bg-amber-50',
        notice.tone === 'error' && 'border-red-200 bg-red-50',
      )}
    >
      <Icon
        icon={
          notice.tone === 'ok' ? CheckCircle2 : notice.tone === 'warn' ? AlertTriangle : WifiOff
        }
        size={18}
        rawColor={notice.tone === 'ok' ? '#007a55' : notice.tone === 'warn' ? '#bb4d00' : '#c10007'}
      />
      <Text
        size="sm"
        className={cn(
          'flex-1',
          notice.tone === 'ok' && 'text-emerald-900',
          notice.tone === 'warn' && 'text-amber-900',
          notice.tone === 'error' && 'text-red-900',
        )}
      >
        {notice.text}
      </Text>
      {notice.tone === 'error' && unsaved > 0 ? (
        <Button size="sm" variant="outline" label="Retry" onPress={onSave} disabled={!canSave} />
      ) : null}
    </View>
  ) : null;

  const header = (
    <View className="gap-3">
      <View className="flex-row items-center gap-2">
        <ClassChip
          testID="att-class-chip"
          level={level}
          section={section}
          dayLabel={dayLabel}
          onPress={() => setClassOpen(true)}
        />
        <Button
          variant="outline"
          size="icon"
          icon={Ellipsis}
          className="h-12 w-12"
          accessibilityLabel="More attendance options"
          onPress={() => setMoreOpen(true)}
          testID="att-more"
        />
      </View>
      {sel ? (
        <View accessibilityRole="tablist" className="bg-muted flex-row rounded-xl p-1">
          {(['list', 'roll'] as const).map((m) => (
            <Pressable
              key={m}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === m }}
              testID={`att-mode-${m}`}
              onPress={() => setMode(m)}
              className={cn(
                'h-10 flex-1 items-center justify-center rounded-lg',
                mode === m && 'bg-card shadow-sm',
              )}
            >
              <Text size="sm" weight={mode === m ? 'semibold' : 'medium'}>
                {m === 'list' ? 'List' : 'Roll call'}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {banner}
    </View>
  );

  const tiles = (
    <View testID="att-today" className="gap-2">
      <View className="flex-row gap-2">
        {[
          {
            label: 'Present',
            value: summary.present,
            box: 'bg-emerald-50',
            text: 'text-emerald-800',
          },
          { label: 'Absent', value: summary.absent.length, box: 'bg-red-50', text: 'text-red-700' },
          {
            label: 'Not marked',
            value: summary.unmarked.length,
            box: 'bg-muted',
            text: 'text-foreground',
          },
        ].map((t) => (
          <View key={t.label} className={cn('flex-1 rounded-xl px-3 py-2', t.box)}>
            <Text size="xs" className={t.text}>
              {t.label}
            </Text>
            <Text size="2xl" weight="semibold" tabular className={t.text}>
              {t.value.toLocaleString()}
            </Text>
          </View>
        ))}
      </View>
      {summary.runAwayed ? (
        <Text size="xs" className="text-amber-700">
          {`${summary.runAwayed} ran away (from the running away check)`}
        </Text>
      ) : null}
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: active || 1, now: marked }}
        className="bg-muted h-1.5 overflow-hidden rounded-full"
      >
        <View
          className="h-full rounded-full bg-emerald-500"
          style={{ width: `${active ? Math.round((marked / active) * 100) : 0}%` }}
        />
      </View>
    </View>
  );

  const restCount = summary.unmarked.length;
  const markAll =
    restCount > 0 ? (
      <Button
        testID="att-mark-all"
        variant="outline"
        size="lg"
        icon={CheckCircle2}
        className="h-12"
        label={
          restCount === active ? 'Mark everyone present' : `Mark the other ${restCount} present`
        }
        onPress={() => setEdits(markRestPresent(students, edits, saved, day))}
      />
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

  const body = !sel ? (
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
  ) : mode === 'roll' ? (
    <RollCall
      key={`${sel}-${day}`}
      queue={queue}
      saved={saved}
      edits={edits}
      setEdits={setEdits}
      day={day}
      onFinish={() => setMode('list')}
    />
  ) : (
    <View className="gap-3">
      {tiles}
      {markAll}
      {chips}
      <View testID="att-list" className="border-border -mx-4 border-t">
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
      </View>
    </View>
  );

  const saveBar =
    sel && students.length && !loading ? (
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
        disabled={!canSave || unsaved === 0}
        onPress={() => setReviewOpen(true)}
      />
    ) : null;

  return (
    <PageLayout title="Attendance" footer={saveBar} onRefresh={onRefresh} refreshing={refreshing}>
      <View testID="attendance-phone" className="-mt-4 gap-4">
        {header}
        {body}
        {/* Room for the save bar. */}
        <View className="h-24" />
      </View>
      <ClassSheet
        open={classOpen}
        onClose={() => setClassOpen(false)}
        level={level}
        section={section}
        onPick={(l, s) => void pick(l, s)}
      />
      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        {[
          {
            icon: Footprints,
            label: 'Running away check',
            onPress: onRunningAway,
            id: 'att-more-running',
          },
          { icon: CalendarDays, label: 'Past days', onPress: onPastDays, id: 'att-more-past' },
          {
            icon: FileText,
            label: exporting ? 'Preparing PDF…' : 'Export month as PDF',
            onPress: onExport,
            id: 'att-more-export',
          },
        ].map((item) => (
          <Pressable
            key={item.id}
            testID={item.id}
            accessibilityRole="button"
            disabled={!sel || (item.id === 'att-more-export' && exporting)}
            onPress={() => {
              setMoreOpen(false);
              item.onPress();
            }}
            className={cn(
              'min-h-12 flex-row items-center gap-3 rounded-xl px-2 active:opacity-70',
              !sel && 'opacity-50',
            )}
          >
            <Icon icon={item.icon} size={20} color="mutedForeground" />
            <Text size="base">{item.label}</Text>
          </Pressable>
        ))}
      </Sheet>
      <ReviewSheet
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Review before saving"
        subtitle={`${level ? `Class ${level} · Section ${section}` : ''} · ${dayLabel}`}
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
          summary.unmarked.length
            ? `${summary.unmarked.length} not marked will be saved as absent and their guardians may get an SMS.`
            : null
        }
        smsLine={
          smsCost > 0
            ? `About ${smsCost} SMS credits${smsBalance !== null ? ` · balance ${smsBalance}` : ''}${lowBalance ? ' is not enough' : ''}`
            : 'No SMS for this save'
        }
        smsWarn={lowBalance}
        saving={saving}
        canSave={canSave && unsaved > 0}
        onConfirm={confirmSave}
      />
    </PageLayout>
  );
}
