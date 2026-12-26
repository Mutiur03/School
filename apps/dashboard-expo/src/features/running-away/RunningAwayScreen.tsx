/**
 * Running away (admin /attendance-double and teacher /teacher/attendance-double): the afternoon
 * check of students who were present this morning and then left without permission. This file
 * loads and saves; phones draw `PhoneRunningAway`, tablets and laptops `WideRunningAway`. On
 * both, students absent this morning (or inactive) can't be marked, and "Save & send SMS" goes
 * through a review step and saves only the changed students.
 *
 * Live data (admin + teacher): GET /api/students/attendance-overview (Nest),
 * GET /api/attendance, /api/sms/settings/public; POST /api/attendance.
 * The attendance routes don't scope teachers to their classes (see docs/web-parity.md), and
 * neither does the web page, so every class is offered to both roles, as on the web.
 */
import { calculateSMSCount } from '@school/shared-schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { AttendanceNotice } from '@/features/attendance/phone/NoticeBanner';
import { clockTime, isoDate, MONTHS } from '@/features/attendance/model';
import { useClassPicker } from '@/features/attendance/useClassPicker';
import { router, usePathname } from 'expo-router';
import { isApiError, type AttendanceStudent } from '@/lib/api';
import { mutationErrorMessage } from '@/features/admin/errors';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { useLeaveGuard } from '@/navigation/LeaveGuard';
import { PhoneRunningAway } from './PhoneRunningAway';
import { WideRunningAway } from './wide/WideRunningAway';
import {
  morningTaken,
  runAwayPayload,
  smsEstimate,
  statusOf,
  stayStats,
  todayMaps,
  toggleRunAway,
  type RunAwayEdits,
} from './model';

const segments = (text: string) => calculateSMSCount(text).count;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function RunningAwayScreen() {
  const { attendance } = useApi();
  const { resolution } = useTenant();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const mobile = useBreakpoint() === 'mobile';

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const todayIso = isoDate(year, month, now.getDate());
  const dayLabel = `Today, ${WEEKDAYS[now.getDay()]} ${now.getDate()} ${(MONTHS[month] ?? '').slice(0, 3)}`;

  const [level, setLevel] = useState<number | null>(null);
  const [section, setSection] = useState<string | null>(null);
  const [edits, setEdits] = useState<RunAwayEdits>({});
  const [notice, setNotice] = useState<AttendanceNotice | null>(null);
  // Start on the class last picked here or in Attendance; the phone class sheet lists recent ones.
  const { picker, remember } = useClassPicker((open) => {
    setLevel((cur) => cur ?? open.level);
    setSection((cur) => cur ?? open.section);
  });
  const [pending, setPending] = useState<(() => void) | null>(null);

  // Same cache keys as the Attendance screen, so both stay in step.
  const key = (...parts: unknown[]) =>
    privateQueryKey(resolution.tenantKey, 'attendance', ...parts);
  const sel = level !== null && section !== null ? { year, level, section } : null;

  const studentsQ = useQuery({
    queryKey: key('students', sel),
    queryFn: ({ signal }) => attendance.students(sel!, signal),
    enabled: !!sel,
    staleTime: 30_000,
  });
  const recordsQ = useQuery({
    queryKey: key('records', sel, month),
    queryFn: ({ signal }) => attendance.records({ ...sel!, month }, signal),
    enabled: !!sel,
  });
  const smsQ = useQuery({
    queryKey: key('sms-public'),
    queryFn: ({ signal }) => attendance.smsSettings(signal),
    enabled: !!sel,
    staleTime: 5_000,
    refetchInterval: 10_000,
  });

  const students = useMemo(() => studentsQ.data ?? [], [studentsQ.data]);
  const maps = useMemo(() => todayMaps(recordsQ.data ?? [], todayIso), [recordsQ.data, todayIso]);
  const taken = morningTaken(students, maps.saved);
  const stats = stayStats(students, edits, maps.saved);
  const unsaved = Object.keys(edits).length;
  const credits = smsEstimate(students, edits, maps, smsQ.data, todayIso, segments);
  const smsCount =
    credits > 0
      ? students.filter(
          (s) =>
            s.available &&
            s.has_phone &&
            !maps.sent[s.id] &&
            statusOf(edits, maps.saved, s.id) === 'run-awayed',
        ).length
      : 0;

  // In-app guard: the sidebar, tab bar, menus and Android back ask before dropping ticks.
  useLeaveGuard(unsaved > 0, {
    title: 'Leave without saving?',
    message: `${unsaved} unsaved ${unsaved === 1 ? 'change is' : 'changes are'} lost if you leave this page now.`,
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || unsaved === 0 || typeof window === 'undefined') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [unsaved]);

  const save = useMutation({
    mutationFn: () => {
      const payload = sel ? runAwayPayload(edits, { ...sel, date: todayIso }) : null;
      if (!payload) throw new Error('No changes to save');
      return attendance.saveAndSend(payload);
    },
    onSuccess: async (res) => {
      setEdits({});
      const left = res.conflicts.length;
      setNotice(
        left
          ? {
              // Only "absent" can clash here, and absent students can't be ticked: theirs stays.
              tone: 'warn',
              text: `Saved, except ${left} ${left === 1 ? 'student' : 'students'} someone else marked absent meanwhile.${res.smsError ? ` SMS failed: ${res.smsError}` : ''}`,
            }
          : res.smsError
            ? { tone: 'warn', text: `Saved, but SMS failed: ${res.smsError}` }
            : {
                tone: 'ok',
                text: `Saved at ${clockTime(new Date())}.${credits > 0 ? ' Guardians of students who left are being texted.' : ''}`,
              },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key('records') }),
        queryClient.invalidateQueries({ queryKey: key('stats') }),
        queryClient.invalidateQueries({ queryKey: key('sms-public') }),
      ]);
    },
    onError: (e) => {
      const offline = isApiError(e) && (e.kind === 'network' || e.kind === 'timeout');
      setNotice({
        tone: 'error',
        offline,
        text: offline
          ? `Not saved: no connection. Your marks are kept on this ${mobile ? 'phone' : 'device'}.`
          : `${mutationErrorMessage(e, 'Failed to save')}. Your marks are kept.`,
      });
    },
  });

  const loading = !!sel && (studentsQ.isPending || recordsQ.isPending);
  const error = studentsQ.error ?? recordsQ.error;

  const pickClass = (l: number, sct: string) => {
    if (l === level && sct === section) return;
    const apply = () => {
      setLevel(l);
      setSection(sct);
      setEdits({});
      setNotice(null);
      remember(l, sct);
    };
    if (unsaved === 0) apply();
    else setPending(() => apply);
  };
  const attendanceHref = pathname.startsWith('/teacher') ? '/teacher/attendance' : '/attendance';
  const openAttendance = () => router.push(attendanceHref);

  const refresh = () => {
    void studentsQ.refetch();
    void recordsQ.refetch();
  };
  const toggle = (s: AttendanceStudent, next: boolean) =>
    setEdits((e) => toggleRunAway(e, maps.saved, s, next));
  const onSave = () => {
    setNotice(null);
    save.mutate();
  };
  const confirmDiscard = (
    <ConfirmDialog
      open={pending !== null}
      title="Discard unsaved changes?"
      message="You have unsaved changes. Changing the class will discard them."
      confirmLabel="Discard & continue"
      onClose={() => setPending(null)}
      onConfirm={() => {
        pending?.();
        setPending(null);
      }}
    />
  );

  if (mobile) {
    return (
      <View className="flex-1" testID="running-away-screen">
        <PhoneRunningAway
          level={level}
          section={section}
          dayLabel={dayLabel}
          onPickClass={pickClass}
          picker={picker}
          students={students}
          saved={maps.saved}
          edits={edits}
          onToggle={toggle}
          stats={stats}
          taken={taken}
          loading={loading}
          error={error}
          onRetry={refresh}
          notice={notice}
          saving={save.isPending}
          onSave={onSave}
          credits={credits}
          smsCount={smsCount}
          smsBalance={smsQ.data?.sms_balance ?? null}
          onTakeAttendance={openAttendance}
          attendanceHref={attendanceHref}
          onRefresh={refresh}
          refreshing={studentsQ.isRefetching || recordsQ.isRefetching}
        />
        {confirmDiscard}
      </View>
    );
  }

  return (
    <>
      <WideRunningAway
        level={level}
        section={section}
        dayLabel={dayLabel}
        onPickClass={pickClass}
        picker={picker}
        students={students}
        saved={maps.saved}
        edits={edits}
        onToggle={toggle}
        onDiscard={() => {
          setEdits({});
          setNotice(null);
        }}
        stats={stats}
        taken={taken}
        loading={loading}
        error={error}
        onRetry={refresh}
        notice={notice}
        saving={save.isPending}
        onSave={onSave}
        credits={credits}
        smsCount={smsCount}
        smsBalance={smsQ.data?.sms_balance ?? null}
        onTakeAttendance={openAttendance}
        attendanceHref={attendanceHref}
        onRefresh={refresh}
        refreshing={studentsQ.isRefetching || recordsQ.isRefetching}
      />
      {confirmDiscard}
    </>
  );
}
