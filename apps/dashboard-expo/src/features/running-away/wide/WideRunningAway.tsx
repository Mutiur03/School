/**
 * The running away check on a tablet or laptop (768px and up), in the frame of the wide
 * attendance page (attendance/wide/WideAttendance):
 *
 * - The class picker with recent classes; ✓ marks classes whose morning attendance is taken.
 * - A grid of students present this morning, then the ones absent this morning, who can only be
 *   changed on the Attendance page.
 * - From 1024px a summary panel sits to the right (counts, who left, Review & save); narrower
 *   screens get the counts above the grid and a save bar once something changed.
 * - On the web from 1024px arrows move between students, Space switches, Ctrl+Enter reviews.
 * Saving goes through the same review as on phones, shown as a centred dialog.
 */
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, View, type ViewStyle } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { CalendarCheck, Footprints, Send } from '@/components/ui/icons';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import type { ClassPickerData } from '@/features/attendance/ClassPickerParts';
import { reviewSmsLine } from '@/features/attendance/model';
import { NoticeBanner, type AttendanceNotice } from '@/features/attendance/phone/NoticeBanner';
import { ReviewSheet } from '@/features/attendance/phone/ReviewSheet';
import { SaveBar } from '@/features/attendance/phone/SaveBar';
import { doneCount } from '@/features/attendance/picker';
import { ClassPicker } from '@/features/attendance/wide/ClassPicker';
import { useWebKeys } from '@/features/attendance/wide/useWebKeys';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useMinWidth } from '@/hooks/useBreakpoint';
import type { AttendanceStatus, AttendanceStudent } from '@/lib/api';
import { cn } from '@/lib/utils';
import { groupByMorning, statusOf, type RunAwayEdits, type stayStats } from '../model';
import { AwayCard, LockedCard } from './AwayCard';

/** Narrowest a student card gets before the grid drops a column. */
const CARD_MIN = 260;
const GAP = 8;

// The summary panel stays in view while the grid scrolls (web only; native scrolls with it).
const stickyRail = (Platform.OS === 'web'
  ? { position: 'sticky', top: 16 }
  : null) as unknown as ViewStyle | null;

type Filter = 'all' | 'ran' | 'absent';

export function WideRunningAway({
  level,
  section,
  dayLabel,
  onPickClass,
  picker,
  students,
  saved,
  edits,
  onToggle,
  onDiscard,
  stats,
  taken,
  loading,
  error,
  onRetry,
  notice,
  saving,
  onSave,
  credits,
  smsCount,
  smsBalance,
  onTakeAttendance,
  attendanceHref,
  onRefresh,
  refreshing,
}: {
  level: number | null;
  section: string | null;
  dayLabel: string;
  onPickClass: (level: number, section: string) => void;
  picker: ClassPickerData;
  students: readonly AttendanceStudent[];
  /** This morning's saved status by student id. */
  saved: Record<number, AttendanceStatus>;
  edits: RunAwayEdits;
  onToggle: (s: AttendanceStudent, ranAway: boolean) => void;
  onDiscard: () => void;
  stats: ReturnType<typeof stayStats>;
  /** Morning attendance is saved for this class. */
  taken: boolean;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  notice: AttendanceNotice | null;
  saving: boolean;
  onSave: () => void;
  credits: number;
  smsCount: number;
  smsBalance: number | null;
  onTakeAttendance: () => void;
  attendanceHref: string;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const rail = useMinWidth('lg');
  const keys = rail && Platform.OS === 'web';
  const [filter, setFilter] = useState<Filter>('all');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [gridWidth, setGridWidth] = useState(0);
  // Keyboard focus; null until an arrow key or Space is used, so mouse users see no ring.
  const [focus, setFocus] = useState<number | null>(null);
  const { classes, sectionsOf, label } = useSchoolClasses();

  const sel = level !== null && section !== null ? label(level, section) : null;
  const attendanceTaken = useMemo(() => {
    const { done, total } = doneCount(classes, sectionsOf, picker.isDone);
    return `Attendance taken: ${done} of ${total}`;
  }, [classes, sectionsOf, picker.isDone]);
  const unsaved = Object.keys(edits).length;
  const ranAway = (s: AttendanceStudent) => statusOf(edits, saved, s.id) === 'run-awayed';
  const { here, away, inactive } = useMemo(
    () => groupByMorning(students, saved),
    [students, saved],
  );
  const ran = here.filter(ranAway);
  const ready = !!sel && !loading && students.length > 0 && taken;
  const canReview = ready && unsaved > 0 && !saving;
  const lowBalance = credits > 0 && smsBalance !== null && smsBalance < credits;

  const cols = Math.max(1, Math.min(4, Math.floor((gridWidth + GAP) / (CARD_MIN + GAP))));
  const cardWidth =
    cols > 1 ? Math.floor((gridWidth - GAP * (cols - 1)) / cols) : ('100%' as const);
  /** Students that can be marked in the current view, in the order they are shown. */
  const markable = filter === 'all' ? here : filter === 'ran' ? ran : [];

  const pick = (l: number, s: string) => {
    onPickClass(l, s);
    setFilter('all');
    setFocus(null);
  };
  const moveTo = (i: number) => {
    const next = Math.max(0, Math.min(markable.length - 1, i));
    setFocus(next);
    const id = markable[next]?.id;
    if (id !== undefined && typeof document !== 'undefined')
      document.getElementById(`ra-card-${id}`)?.scrollIntoView({ block: 'nearest' });
  };
  useWebKeys(keys && ready && !reviewOpen, (k) => {
    if (k.ctrl) {
      if (k.key !== 'Enter' || !canReview) return false;
      setReviewOpen(true);
      return true;
    }
    if (!markable.length) return false;
    const at = Math.min(focus ?? 0, markable.length - 1);
    const s = markable[at];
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
      case ' ':
        if (focus === null) moveTo(0);
        else if (s) onToggle(s, !ranAway(s));
        return true;
      default:
        return false;
    }
  });

  const counts = [
    { label: 'Present this morning', value: stats.morningPresent, dot: 'bg-emerald-600' },
    { label: 'Still here', value: stats.present, dot: 'bg-slate-900' },
    { label: 'Ran away', value: stats.runAwayed, dot: 'bg-amber-500' },
    { label: 'Absent this morning', value: stats.absent, dot: 'bg-red-500' },
    ...(stats.notMarked
      ? [{ label: 'Not marked', value: stats.notMarked, dot: 'bg-slate-400' }]
      : []),
  ];
  const total = stats.present + stats.runAwayed;
  const progress = (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total || 1, now: stats.runAwayed }}
      className="bg-muted h-2 flex-row overflow-hidden rounded-full"
    >
      <View
        className="h-full bg-slate-900"
        style={{ width: `${total ? (stats.present / total) * 100 : 0}%` }}
      />
      <View
        className="h-full bg-amber-500"
        style={{ width: `${total ? (stats.runAwayed / total) * 100 : 0}%` }}
      />
    </View>
  );
  // A fifth tile (Not marked) leaves less room, so the long labels shorten to "Present AM".
  const tiles = (
    <View className="flex-row gap-2.5">
      {counts.map((t) => (
        <View
          key={t.label}
          className="border-border bg-card min-w-0 rounded-xl border px-3.5 py-2.5"
          style={{ flex: 1 }}
        >
          <View className="flex-row items-center gap-1.5">
            <View className={cn('h-2 w-2 rounded-full', t.dot)} />
            <Text size="xs" color="mutedForeground" numberOfLines={1} className="shrink">
              {counts.length > 4 ? t.label.replace('this morning', 'AM') : t.label}
            </Text>
          </View>
          <Text size="2xl" weight="semibold" tabular>
            {t.value.toLocaleString()}
          </Text>
        </View>
      ))}
    </View>
  );

  const filters = (
    <View className="flex-row flex-wrap items-center gap-2">
      {(
        [
          ['all', 'All', students.length],
          ['ran', 'Ran away', ran.length],
          ['absent', 'Absent', away.length],
        ] as const
      ).map(([f, text, count]) => {
        const on = filter === f;
        return (
          <Pressable
            key={f}
            testID={`ra-filter-${f}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => {
              setFilter(f);
              setFocus(null);
            }}
            className={cn(
              'h-9 flex-row items-center gap-1.5 rounded-full border px-3.5',
              on ? 'border-foreground bg-foreground' : 'border-border bg-card',
            )}
          >
            <Text size="sm" weight="semibold" className={on ? 'text-background' : undefined}>
              {text}
            </Text>
            <Text size="sm" tabular className={on ? 'text-slate-300' : 'text-slate-500'}>
              {count}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const markCards = (list: readonly AttendanceStudent[]) => (
    <View className="flex-row flex-wrap" style={{ gap: GAP }}>
      {list.map((s, i) => (
        <View key={s.id} nativeID={`ra-card-${s.id}`} style={{ width: cardWidth }}>
          <AwayCard
            testID={`ra-card-${s.id}`}
            student={s}
            ranAway={ranAway(s)}
            changed={s.id in edits}
            focused={focus === i}
            onMark={(next) => {
              setFocus(null);
              onToggle(s, next);
            }}
          />
        </View>
      ))}
    </View>
  );
  const lockedCards = (list: readonly AttendanceStudent[]) => (
    <View className="flex-row flex-wrap" style={{ gap: GAP }}>
      {list.map((s) => {
        const absent = s.available && saved[s.id] === 'absent';
        return (
          <View key={s.id} style={{ width: cardWidth }}>
            <LockedCard
              testID={`ra-card-${s.id}`}
              student={s}
              absent={absent}
              note={
                !s.available ? 'No longer active' : absent ? 'Absent' : 'Not marked this morning'
              }
            />
          </View>
        );
      })}
    </View>
  );
  const locked = filter === 'all' ? [...away, ...inactive] : filter === 'absent' ? away : [];
  const list = (
    <View
      testID="ra-grid"
      className="gap-3"
      onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}
    >
      {markable.length ? (
        <>
          <View className="mt-1 flex-row flex-wrap items-center gap-x-1.5">
            <Text size="sm" weight="semibold" accessibilityRole="header" className="mr-0.5">
              {filter === 'ran' ? 'Ran away' : 'Present this morning'}
            </Text>
            <Text size="sm" color="mutedForeground">
              {keys ? 'click a name or' : 'tap a name or'}
            </Text>
            <Icon icon={Footprints} size={16} rawColor="#bb4d00" />
            <Text size="sm" color="mutedForeground">
              {filter === 'ran' ? 'to change it' : 'for anyone who left'}
            </Text>
          </View>
          {markCards(markable)}
        </>
      ) : filter !== 'absent' ? (
        <Text size="sm" color="mutedForeground" className="py-6 text-center">
          {filter === 'ran'
            ? 'Nobody is marked as ran away.'
            : 'Nobody was present in this class this morning.'}
        </Text>
      ) : null}
      {locked.length ? (
        <>
          <View className="mt-1 flex-row flex-wrap items-center gap-x-1.5">
            <Text size="sm" weight="semibold" accessibilityRole="header" className="mr-0.5">
              {away.length ? 'Absent this morning' : 'No longer active'}
            </Text>
            {away.length ? (
              <Text size="sm" color="mutedForeground">
                can only be changed on the Attendance page
              </Text>
            ) : null}
          </View>
          {lockedCards(locked)}
        </>
      ) : filter === 'absent' ? (
        <Text size="sm" color="mutedForeground" className="py-6 text-center">
          Nobody was absent this morning.
        </Text>
      ) : null}
    </View>
  );

  const body = !sel ? (
    <EmptyState message="Choose a class to check who left." />
  ) : error && !taken ? (
    <ErrorState title="Couldn't load the class" message={error.message} onRetry={onRetry} />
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
  ) : !taken ? (
    <View
      testID="ra-need-attendance"
      className="border-border bg-card items-center gap-3 rounded-2xl border px-5 py-12"
    >
      <View className="bg-muted h-14 w-14 items-center justify-center rounded-full">
        <Icon icon={CalendarCheck} size={24} color="mutedForeground" />
      </View>
      <Text size="lg" weight="bold" accessibilityRole="header" className="text-center">
        Take attendance first
      </Text>
      <Text size="sm" color="mutedForeground" className="max-w-[440px] text-center">
        {`Morning attendance hasn’t been saved for ${sel} yet, so there is no list of who came to school today.`}
      </Text>
      <Button
        testID="ra-take-attendance"
        className="mt-1 h-11"
        label="Take attendance"
        href={attendanceHref}
        onPress={onTakeAttendance}
      />
    </View>
  ) : (
    <>
      {filters}
      {list}
    </>
  );

  const smsLine = !unsaved
    ? 'No texts to send'
    : credits > 0
      ? `About ${credits} SMS ${credits === 1 ? 'credit' : 'credits'}${smsBalance !== null ? ` · balance ${smsBalance.toLocaleString('en-US')}` : ''}${lowBalance ? ' is not enough' : ''}`
      : 'No SMS for this save';
  const warnSms = unsaved > 0 && lowBalance;
  const summaryRail = (
    <View
      testID="ra-summary"
      className="border-border bg-card w-[280px] gap-4 rounded-2xl border p-4 xl:w-[300px]"
      style={stickyRail}
    >
      <Text size="xs" weight="semibold" caps color="mutedForeground">
        {`${sel} today`}
      </Text>
      <View className="gap-2">
        {counts.map((t) => (
          <View key={t.label} className="flex-row items-center gap-2">
            <View className={cn('h-2 w-2 rounded-full', t.dot)} />
            <Text size="sm" style={{ flex: 1 }}>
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
          Left school
        </Text>
        {ran.length ? (
          <ScrollView style={{ maxHeight: 160 }} nestedScrollEnabled>
            <View className="flex-row flex-wrap gap-1.5">
              {ran.map((s) => (
                <View key={s.id} className="rounded-full bg-amber-100 px-2.5 py-1">
                  <Text size="xs" className="text-amber-800">
                    {`${s.roll} ${s.name}`}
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
      <Text size="xs" color={warnSms ? 'destructive' : 'mutedForeground'} tabular>
        {smsLine}
      </Text>
      <View className="gap-2">
        <Button
          testID="ra-review-open"
          size="lg"
          icon={unsaved ? Send : undefined}
          label={saving ? 'Saving…' : unsaved ? 'Review & save' : 'Nothing new to save'}
          disabled={!canReview}
          onPress={() => setReviewOpen(true)}
        />
        {canReview ? (
          <Button
            testID="ra-discard"
            variant="ghost"
            size="sm"
            label="Discard changes"
            onPress={onDiscard}
          />
        ) : null}
      </View>
      {keys ? (
        <View className="border-border gap-0.5 border-t pt-3">
          <Text size="xs" weight="semibold">
            Keyboard
          </Text>
          <Text size="xs" color="mutedForeground">
            Arrows move · Space switches
          </Text>
          <Text size="xs" color="mutedForeground">
            Ctrl+Enter reviews
          </Text>
        </View>
      ) : null}
    </View>
  );

  const saveBar =
    !rail && canReview ? (
      <SaveBar
        testID="ra-unsaved"
        title={`${stats.runAwayed} marked as ran away`}
        detail={
          smsCount > 0
            ? `About ${smsCount} SMS to guardians`
            : `${unsaved} unsaved ${unsaved === 1 ? 'change' : 'changes'}`
        }
        onDiscard={onDiscard}
        onPress={() => setReviewOpen(true)}
      />
    ) : null;

  return (
    <PageLayout
      title="Running Away"
      description={sel ? `${sel} · ${dayLabel}` : dayLabel}
      onRefresh={onRefresh}
      refreshing={refreshing}
      footer={saveBar}
    >
      <View testID="running-away-wide" className="-mt-4 gap-4">
        <ClassPicker
          level={level}
          section={section}
          picker={{ ...picker, summary: attendanceTaken }}
          laptop={keys}
          onPick={pick}
        />
        <NoticeBanner
          saving={saving}
          notice={notice}
          showRetry={unsaved > 0}
          canSave={!saving}
          onRetry={onSave}
        />
        <View className="flex-row items-start gap-5">
          <View className="min-w-0 gap-3" style={{ flex: 1 }}>
            {!rail && ready ? (
              <>
                {tiles}
                {progress}
              </>
            ) : null}
            {body}
          </View>
          {rail && ready ? summaryRail : null}
        </View>
      </View>
      <ReviewSheet
        asDialog
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Save running away?"
        subtitle={sel ? `${sel} · ${dayLabel.replace(/^Today, /, '')}` : dayLabel}
        tiles={[
          { label: 'Ran away', value: stats.runAwayed, tone: 'ran' },
          { label: 'Still here', value: stats.present, tone: 'neutral' },
        ]}
        namesLabel="Left school"
        names={ran.map((s) => `${s.roll} · ${s.name}`)}
        warning={null}
        smsLine={reviewSmsLine(smsCount, credits, smsBalance)}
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
