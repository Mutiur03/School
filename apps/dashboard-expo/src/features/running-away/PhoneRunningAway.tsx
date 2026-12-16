/**
 * The running away check on a phone (mockup "Running away"). Same frame as phone attendance:
 * the class chip stays at the top with today's counts (Present this morning, Still here, Ran
 * away), and only the list scrolls. Students present this morning come first and a tap switches
 * Here / Ran away; students absent this morning are listed after them and can't be changed here.
 * The save bar appears once someone is marked, and saving goes through a review sheet.
 */
import { useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { ScrollView } from '@/components/ui/ScrollView';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import type { AttendanceStatus, AttendanceStudent } from '@/lib/api';
import { cn } from '@/lib/utils';
import { linkProps } from '@/navigation/linkProps';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import type { ClassPickerData } from '@/features/attendance/ClassPickerParts';
import { reviewSmsLine } from '@/features/attendance/model';
import { ClassChip, ClassSheet } from '@/features/attendance/phone/ClassChip';
import { NoticeBanner, type AttendanceNotice } from '@/features/attendance/phone/NoticeBanner';
import { PhoneRow } from '@/features/attendance/phone/PhoneRow';
import { ReviewSheet } from '@/features/attendance/phone/ReviewSheet';
import { SaveBar } from '@/features/attendance/phone/SaveBar';
import { Sheet } from '@/features/attendance/phone/Sheet';
import { isLocked, statusOf, type RunAwayEdits } from './model';

export function PhoneRunningAway({
  level,
  section,
  dayLabel,
  onPickClass,
  picker,
  students,
  saved,
  edits,
  onToggle,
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
  stats: { morningPresent: number; present: number; runAwayed: number };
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
  const [classOpen, setClassOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const { label } = useSchoolClasses();
  const sel = level !== null && section !== null;
  const unsaved = Object.keys(edits).length;
  const ranAway = (s: AttendanceStudent) => statusOf(edits, saved, s.id) === 'run-awayed';
  const absentMorning = (s: AttendanceStudent) => (saved[s.id] ?? 'absent') === 'absent';
  const here = students.filter((s) => s.available && !absentMorning(s));
  const away = students.filter((s) => s.available && absentMorning(s));
  const inactive = students.filter((s) => !s.available);
  const ran = here.filter(ranAway);
  const lowBalance = credits > 0 && smsBalance !== null && smsBalance < credits;
  const ready = sel && !loading && students.length > 0 && taken;

  const refresh = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />;
  const heading = (text: string) => (
    <View className="border-border border-b bg-slate-50 px-4 py-2">
      <Text size="xs" weight="semibold" caps color="mutedForeground">
        {text}
      </Text>
    </View>
  );

  const tiles = (
    <View className="flex-row gap-2">
      {[
        { label: 'Present AM', value: stats.morningPresent, dot: 'bg-emerald-600' },
        { label: 'Still here', value: stats.present, dot: 'bg-slate-900' },
        { label: 'Ran away', value: stats.runAwayed, dot: 'bg-amber-500' },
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
  const total = stats.present + stats.runAwayed;
  const bar = (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total || 1, now: stats.runAwayed }}
      className="bg-muted h-1.5 flex-row overflow-hidden rounded-full"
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

  const state = !sel ? (
    <EmptyState message="Choose a class to check who left." />
  ) : error && !students.length ? (
    <ErrorState title="Couldn't load the class" message={error.message} onRetry={onRetry} />
  ) : loading ? (
    <View className="gap-2">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} height={56} />
      ))}
    </View>
  ) : !students.length ? (
    <EmptyState message="No students in this class." />
  ) : !taken ? (
    <View className="items-center gap-3 py-10">
      <Text size="sm" color="mutedForeground" className="text-center">
        Morning attendance hasn’t been saved for this class yet.
      </Text>
      <Button
        variant="outline"
        label="Take attendance"
        href={attendanceHref}
        onPress={onTakeAttendance}
      />
    </View>
  ) : null;

  const body = state ? (
    <ScrollView className="flex-1" contentContainerClassName="grow p-4" refreshControl={refresh}>
      {state}
    </ScrollView>
  ) : (
    <>
      <View className="gap-2.5 px-3 pb-2 pt-3">
        {tiles}
        {bar}
      </View>
      <ScrollView
        testID="ra-phone-list"
        className="border-border flex-1 border-t"
        refreshControl={refresh}
      >
        {here.length ? heading('Present this morning · tap who left') : null}
        {here.map((s) => {
          const r = ranAway(s);
          return (
            <PhoneRow
              key={s.id}
              testID={`ra-row-${s.id}`}
              student={s}
              tone={r ? 'ran' : 'here'}
              changed={s.id in edits}
              note={s.id in edits ? 'Not saved yet' : undefined}
              locked={isLocked(s, saved)}
              hint={r ? 'Marks as here' : 'Marks as ran away'}
              onPress={() => onToggle(s, !r)}
            />
          );
        })}
        {away.length ? heading('Absent this morning') : null}
        {away.map((s) => (
          <PhoneRow
            key={s.id}
            testID={`ra-row-${s.id}`}
            student={s}
            tone="absent"
            locked
            onPress={() => {}}
          />
        ))}
        {inactive.map((s) => (
          <PhoneRow
            key={s.id}
            testID={`ra-row-${s.id}`}
            student={s}
            tone="none"
            locked
            onPress={() => {}}
          />
        ))}
        <Text size="xs" color="mutedForeground" className="px-4 py-4 text-center">
          Absent students can only be changed on the Attendance page.
        </Text>
      </ScrollView>
    </>
  );

  const offline = notice?.offline === true;
  const saveBar =
    ready && unsaved > 0 && !saving ? (
      <SaveBar
        docked
        testID="ra-unsaved"
        title={`${stats.runAwayed} marked as ran away`}
        detail={
          offline
            ? 'Not saved yet. Kept on this phone.'
            : smsCount > 0
              ? `About ${smsCount} SMS to guardians`
              : `${unsaved} unsaved ${unsaved === 1 ? 'change' : 'changes'}`
        }
        warn={offline}
        onPress={() => setReviewOpen(true)}
      />
    ) : null;

  return (
    <View testID="running-away-phone" className="bg-background flex-1">
      <NavbarSlot
        more={{
          label: 'More attendance actions',
          onPress: () => setMoreOpen(true),
          testID: 'ra-more',
        }}
      />
      <View className="border-border flex-row items-center gap-2 border-b px-3 py-2.5">
        <ClassChip
          testID="ra-class-chip"
          level={level}
          section={section}
          dayLabel={dayLabel}
          onPress={() => setClassOpen(true)}
        />
      </View>
      {saving || notice ? (
        <View className="mx-3 mt-2.5">
          <NoticeBanner
            saving={saving}
            notice={notice}
            showRetry={unsaved > 0}
            canSave={!saving}
            onRetry={onSave}
          />
        </View>
      ) : null}
      {body}
      {saveBar}
      <ClassSheet
        open={classOpen}
        onClose={() => setClassOpen(false)}
        level={level}
        section={section}
        picker={picker}
        onPick={(l, s) => {
          setClassOpen(false);
          onPickClass(l, s);
        }}
      />
      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <Pressable
          testID="ra-more-attendance"
          accessibilityRole="button"
          accessibilityHint="Morning attendance for this class"
          {...linkProps(attendanceHref, () => {
            setMoreOpen(false);
            onTakeAttendance();
          })}
          className="min-h-14 justify-center rounded-xl px-2 py-2 active:opacity-70"
        >
          <Text size="base" weight="medium">
            Take attendance
          </Text>
          <Text size="xs" color="mutedForeground">
            Morning attendance for this class
          </Text>
        </Pressable>
      </Sheet>
      <ReviewSheet
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Save running away?"
        subtitle={
          level !== null && section !== null
            ? `${label(level, section)} · ${dayLabel.replace(/^Today, /, '')}`
            : dayLabel
        }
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
        canSave={!saving && unsaved > 0}
        onConfirm={() => {
          onSave();
          setReviewOpen(false);
        }}
      />
    </View>
  );
}
