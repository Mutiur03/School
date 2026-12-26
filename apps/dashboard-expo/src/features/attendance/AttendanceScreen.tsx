/**
 * Attendance for /admin and /teacher: picks the class, loads its students and the month's saved
 * marks, keeps today's unsaved marks (also as a device draft), and saves with SMS to guardians
 * (POST /api/attendance with an `sms` block).
 *
 * Tablets and laptops: `WideAttendance` takes today's attendance (class picker, a grid of student
 * cards, a summary panel from 1024px, keyboard marking on the web); its Month sheet tab shows
 * `MonthSheet`, the month's saved attendance, read only.
 * Phones: `PhoneAttendance` takes today's attendance (whole-row taps, roll call, a review sheet
 * before saving); ⋯ › Past days opens the same read-only month sheet on its own screen.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { calculateSMSCount } from '@school/shared-schemas';
import { router, usePathname } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { ScrollView } from '@/components/ui/ScrollView';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useLeaveGuard } from '@/navigation/LeaveGuard';
import { openPdf } from '@/lib/files/open-pdf';
import { pdfFileName } from '@/lib/files/pdf-name';
import { AlertTriangle, ChevronLeft } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import {
  isApiError,
  type AttendanceRecordRow,
  type AttendanceToday,
  type SaveAttendancePayload,
} from '@/lib/api';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { useTenantStorage } from '@/tenant/useTenantStorage';
import {
  isOffDate,
  nextSchoolDay,
  useWeeklyOffDays,
  WEEKDAY_NAMES,
} from '@/features/school/weekly-off';
import { MarksListPopup } from '@/features/marks/MarksPopups';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { confirmDiscard } from './confirm';
import { PhoneAttendance } from './phone/PhoneAttendance';
import { todayQueryKey, useClassPicker } from './useClassPicker';
import type { AttendanceNotice } from './phone/NoticeBanner';

import { MonthSheet } from './MonthSheet';
import { WideAttendance } from './wide/WideAttendance';
import {
  attendanceSmsEstimate,
  buildMaps,
  buildSavePayload,
  cellKey,
  clockTime,
  conflicted,
  draftKey,
  isoDate,
  liveEdits,
  MONTHS,
  NO_MARKS,
  parseDraft,
  serializeDraft,
  settle,
  STATUS_WORD,
  withEdits,
  type LocalEdits,
  type Marks,
} from './model';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const segments = (text: string) => calculateSMSCount(text).count;

export function AttendanceScreen() {
  const mobile = useBreakpoint() === 'mobile';
  const { attendance } = useApi();
  const { label } = useSchoolClasses();
  const { resolution } = useTenant();
  const storage = useTenantStorage();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const pathname = usePathname();
  // Every size opens on today's flow; "Past days" on phones and the "Month sheet" tab on wider
  // screens show the read-only month sheet instead.
  const [history, setHistory] = useState(false);
  const [pulling, setPulling] = useState(false);
  const { days: offDays } = useWeeklyOffDays();

  const now = new Date();
  const todayDay = now.getDate();
  const [month, setMonth] = useState(now.getMonth());
  const [year, setYear] = useState(now.getFullYear());
  const [level, setLevel] = useState<number | null>(null);
  const [section, setSection] = useState<string | null>(null);
  const [marks, setMarks] = useState<Marks>(NO_MARKS);
  // Asking about students someone else changed while they were being marked here.
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<AttendanceNotice | null>(null);
  // Open on the last class picked on this device (shared with Marks entry and the running away
  // check), in its most recent section here; the picker lists the recent classes.
  const { picker, remember } = useClassPicker((open) => {
    setLevel((cur) => cur ?? open.level);
    setSection((cur) => cur ?? open.section);
  });
  const saving = useRef(false);
  const [refreshing, setRefreshing] = useState(false);

  const isCurrentMonth = month === now.getMonth() && year === now.getFullYear();
  const todayIso = isoDate(now.getFullYear(), now.getMonth(), todayDay);
  const sel = level !== null && section !== null ? { year, level, section } : null;
  const key = (...parts: unknown[]) =>
    privateQueryKey(resolution.tenantKey, 'attendance', ...parts);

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
  });

  const save = useMutation({
    mutationFn: (vars: { payload: SaveAttendancePayload; month: number; texts: boolean }) =>
      attendance.saveAndSend(vars.payload),
    onSuccess: (res, { payload, month: m, texts }) => {
      // Write the saved day into the cached month right away, so the sheet never shows stale
      // data (and a second Save can't resend it) while the refetch below is in flight.
      const sel0 = { year: payload.year, level: payload.level, section: payload.section };
      queryClient.setQueryData<AttendanceRecordRow[]>(key('records', sel0, m), (prev = []) => {
        const left = new Set(res.conflicts);
        const stored = payload.records.filter((r) => !left.has(r.studentId));
        const byStudent = new Map(stored.map((r) => [r.studentId, r.status]));
        const kept = prev.filter((r) => !(r.date === payload.date && byStudent.has(r.student_id)));
        return [
          ...kept,
          ...stored.map((r) => ({
            id: 0,
            student_id: r.studentId,
            date: payload.date,
            status: r.status,
            send_msg: false,
          })),
        ];
      });
      // The class shows as done in the picker right away.
      if (payload.date === todayIso && payload.records.length)
        queryClient.setQueryData<AttendanceToday>(
          todayQueryKey(resolution.tenantKey, todayIso),
          (prev) =>
            prev
              ? {
                  ...prev,
                  classes: [
                    ...prev.classes.filter(
                      (c) => c.level !== payload.level || c.section !== payload.section,
                    ),
                    { level: payload.level, section: payload.section, done: true },
                  ],
                }
              : prev,
        );
      const clashes = res.conflicts.length;
      if (clashes) {
        // Keep those marks; the refetch below brings the other statuses to choose from.
        const day = Number(payload.date.slice(-2));
        const keep = new Set(res.conflicts.map((id) => cellKey(id, day)));
        setMarks((m) => ({
          ...m,
          edits: Object.fromEntries(Object.entries(m.edits).filter(([k]) => keep.has(k))),
        }));
        setAsking(true);
      } else setMarks(NO_MARKS);
      setNotice(
        clashes
          ? {
              tone: 'warn',
              text: `Saved, except ${clashes} ${clashes === 1 ? 'student' : 'students'} someone else changed meanwhile.${res.smsError ? ` SMS failed: ${res.smsError}` : ''}`,
            }
          : res.smsError
            ? { tone: 'warn', text: `Attendance saved, but SMS failed: ${res.smsError}` }
            : {
                tone: 'ok',
                text: `Saved at ${clockTime(new Date())}: ${res.present} present, ${res.absent} absent.${texts ? ' Texts to guardians are going out.' : ''}`,
              },
      );
    },
    onError: (e) => {
      const offline = isApiError(e) && (e.kind === 'network' || e.kind === 'timeout');
      setNotice({
        tone: 'error',
        offline,
        text: offline
          ? `Not saved: no connection. Your marks are kept on this ${mobile ? 'phone' : 'device'}.`
          : `${e.message || 'Failed to save attendance'}. Your changes are kept.`,
      });
    },
    onSettled: async () => {
      // Refresh every attendance query of this school (sheet, students, today's stats/SMS),
      // and keep Save locked until that is done.
      await queryClient.invalidateQueries({ queryKey: key() }).catch(() => {});
      saving.current = false;
      setRefreshing(false);
    },
  });

  const students = useMemo(() => studentsQ.data ?? [], [studentsQ.data]);
  const { attendance: saved } = useMemo(
    () => buildMaps(recordsQ.data ?? [], year, month),
    [recordsQ.data, year, month],
  );
  const edits = useMemo(() => liveEdits(marks.edits, saved), [marks.edits, saved]);
  const setEdits = (next: LocalEdits) => setMarks((m) => withEdits(m, next, saved));
  const clashing = useMemo(
    () => conflicted(students, marks, saved, todayDay),
    [students, marks, saved, todayDay],
  );
  const unsaved = Object.keys(edits).length;
  const sentMap = useMemo(
    () => buildMaps(recordsQ.data ?? [], year, month).sent,
    [recordsQ.data, year, month],
  );
  const smsEst = isCurrentMonth
    ? attendanceSmsEstimate(
        students,
        edits,
        saved,
        sentMap,
        smsQ.data,
        todayIso,
        todayDay,
        segments,
      )
    : { count: 0, cost: 0 };
  const smsCost = smsEst.cost;

  // In-app guard: the sidebar, tab bar, menus and Android back ask before dropping ticks.
  useLeaveGuard(unsaved > 0, {
    title: 'Leave without saving?',
    message: `${unsaved} unsaved attendance ${unsaved === 1 ? 'change is' : 'changes are'} lost if you leave this page now.`,
  });

  // Web: beforeunload guard while there are unsaved ticks.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || unsaved === 0) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [unsaved]);

  // Today's unsaved marks are kept on this device per class, so a closed app or a lost
  // connection doesn't lose them. Restored once per class/day, after its saved records load.
  const dKey = sel && isCurrentMonth ? draftKey(sel.level, sel.section) : null;
  const draftFor = useRef<string | null>(null);
  const draftReady = !!dKey && studentsQ.isSuccess && recordsQ.isSuccess;
  useEffect(() => {
    if (!draftReady || !dKey || draftFor.current === dKey) return;
    let alive = true;
    void storage
      .get(dKey)
      .then((raw) => {
        if (!alive) return;
        draftFor.current = dKey;
        const restored = parseDraft(raw, students, saved, todayDay, todayIso);
        const n = Object.keys(restored.edits).length;
        if (!n) return;
        setMarks((m) => (Object.keys(m.edits).length ? m : restored));
        setNotice({
          tone: 'warn',
          text: `${n} unsaved ${n === 1 ? 'mark' : 'marks'} from earlier ${n === 1 ? 'is' : 'are'} back. Save to send them.`,
        });
      })
      .catch(() => {
        if (alive) draftFor.current = dKey;
      });
    return () => {
      alive = false;
    };
  }, [draftReady, dKey, storage, students, saved, todayDay, todayIso]);
  useEffect(() => {
    if (!dKey || draftFor.current !== dKey) return;
    // Batched: the device store is slow to write, and taps come quickly.
    const t = setTimeout(() => {
      const write = unsaved
        ? storage.set(dKey, serializeDraft({ edits, bases: marks.bases }, todayDay, todayIso))
        : storage.remove(dKey);
      void write.catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [edits, marks.bases, unsaved, dKey, storage, todayDay, todayIso]);

  const okToDiscard = async (what: string) => {
    if (unsaved === 0) return true;
    const ok = await confirmDiscard(
      `You have unsaved attendance. Changing the ${what} will discard it.`,
    );
    if (ok) {
      setMarks(NO_MARKS);
      setAsking(false);
      // The class may change in the same update, so drop its device draft here too.
      if (dKey) void storage.remove(dKey).catch(() => {});
    }
    return ok;
  };
  const exportPdf = async () => {
    if (!sel || exporting) return;
    if (unsaved > 0) {
      const ok = await confirmDiscard(
        'You have unsaved attendance changes. Export uses saved data only. Continue?',
        { title: 'Unsaved changes', confirmLabel: 'Export anyway' },
      );
      if (!ok) return;
    }
    setExporting(true);
    try {
      const r = await openPdf(
        () => attendance.sheetPdf({ year, month, level: sel.level, section: sel.section }),
        pdfFileName(['attendance', `class-${sel.level}`, sel.section, MONTHS[month], year]),
      );
      if (r === 'unavailable') toast.error("This device can't open the PDF.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to export attendance sheet');
    } finally {
      setExporting(false);
    }
  };
  const stepMonth = async (delta: number) => {
    if (!(await okToDiscard('month'))) return;
    const d = new Date(year, month + delta, 1);
    setMonth(d.getMonth());
    setYear(d.getFullYear());
  };

  const loading = !!sel && (studentsQ.isPending || recordsQ.isPending);
  const loadError = studentsQ.error ?? recordsQ.error;
  const canSave =
    !save.isPending &&
    !refreshing &&
    !!sel &&
    isCurrentMonth &&
    students.length > 0 &&
    !loading &&
    !loadError;

  const onSave = () => {
    if (!sel || !canSave || unsaved === 0 || saving.current) return; // double-submit guard
    if (clashing.length) {
      // Phones: after the review sheet has closed.
      setTimeout(() => setAsking(true), mobile ? 320 : 0);
      return;
    }
    saving.current = true;
    setNotice(null);
    setRefreshing(true);
    save.mutate({
      payload: buildSavePayload(students, marks, saved, { ...sel, month, day: todayDay }),
      month,
      texts: smsCost > 0,
    });
  };

  const pickClass = async (l: number, sct: string) => {
    if (l === level && sct === section) return true;
    if (!(await okToDiscard('class'))) return false;
    setLevel(l);
    setSection(sct);
    setNotice(null);
    remember(l, sct);
    return true;
  };
  const backToToday = () => {
    setMonth(now.getMonth());
    setYear(now.getFullYear());
    setHistory(false);
  };
  const pull = async () => {
    setPulling(true);
    await Promise.all([studentsQ.refetch(), recordsQ.refetch(), smsQ.refetch()]).catch(() => {});
    setPulling(false);
  };

  const offDay = isOffDate(todayIso, offDays)
    ? { name: WEEKDAY_NAMES[now.getDay()]!, back: nextSchoolDay(todayIso, offDays) }
    : null;
  const dayLabel = `Today, ${WEEKDAYS[now.getDay()]} ${todayDay} ${(MONTHS[now.getMonth()] ?? '').slice(0, 3)}`;
  const retryLoad = () => {
    void studentsQ.refetch();
    void recordsQ.refetch();
  };
  const runningAwayHref = pathname.startsWith('/teacher')
    ? '/teacher/attendance-double'
    : '/attendance-double';
  const openRunningAway = () => router.push(runningAwayHref);

  const settleAll = (mine: boolean) => {
    const ids = clashing.map((s) => s.id);
    setMarks((m) => settle(m, ids, mine, saved, todayDay));
    setAsking(false);
    setNotice(null);
  };
  const clashText = `Someone else changed ${clashing.length} ${clashing.length === 1 ? 'student' : 'students'} you marked`;
  // Until something else needs saying, tell about a clash as soon as it shows up.
  const shownNotice: AttendanceNotice | null =
    notice ?? (clashing.length ? { tone: 'warn', text: `${clashText}. Save to compare.` } : null);
  const clashPopup = (
    <MarksListPopup
      wide={!mobile}
      open={asking && clashing.length > 0}
      onClose={() => setAsking(false)}
      tone="amber"
      icon={AlertTriangle}
      title={clashText}
      text="Pick which to keep. To choose one by one, close this and tap the student. Nothing is overwritten until you save."
      lines={clashing.map((s) => {
        const k = cellKey(s.id, todayDay);
        return {
          roll: s.roll,
          name: s.name,
          text: `Saved as ${saved[k] ? STATUS_WORD[saved[k]] : 'not marked'}, you marked ${STATUS_WORD[edits[k]!]}`,
        };
      })}
      buttons={[
        { label: 'Use mine', onPress: () => settleAll(true), testID: 'att-clash-mine' },
        {
          label: 'Keep theirs',
          primary: true,
          onPress: () => settleAll(false),
          testID: 'att-clash-theirs',
        },
      ]}
      testID="att-clash"
    />
  );

  const monthSheet = (
    <MonthSheet
      students={students}
      saved={saved}
      year={year}
      month={month}
      now={now}
      offDays={offDays}
      onStep={(d) => void stepMonth(d)}
      onExport={() => void exportPdf()}
      exporting={exporting}
      loading={loading}
      error={loadError}
      onRetry={retryLoad}
      phone={mobile}
    />
  );

  if (mobile && !history) {
    return (
      <View className="flex-1" testID="attendance-screen">
        <PhoneAttendance
          level={level}
          section={section}
          dayLabel={dayLabel}
          onPickClass={pickClass}
          picker={picker}
          students={students}
          saved={saved}
          edits={edits}
          setEdits={setEdits}
          day={todayDay}
          loading={loading}
          loadError={loadError}
          onRetryLoad={retryLoad}
          notice={shownNotice}
          saving={save.isPending}
          canSave={canSave}
          onSave={onSave}
          smsCost={smsCost}
          smsCount={smsEst.count}
          smsBalance={smsQ.data?.sms_balance ?? null}
          onRunningAway={openRunningAway}
          runningAwayHref={runningAwayHref}
          onPastDays={() => setHistory(true)}
          onExport={() => void exportPdf()}
          exporting={exporting}
          onRefresh={() => void pull()}
          refreshing={pulling}
          offDay={offDay}
        />
        {clashPopup}
      </View>
    );
  }

  if (!mobile) {
    return (
      <View className="flex-1" testID="attendance-screen">
        <WideAttendance
          level={level}
          section={section}
          dayLabel={dayLabel}
          onPickClass={pickClass}
          picker={picker}
          students={students}
          saved={saved}
          edits={edits}
          setEdits={setEdits}
          day={todayDay}
          loading={loading}
          loadError={loadError}
          onRetryLoad={retryLoad}
          notice={shownNotice}
          saving={save.isPending}
          canSave={canSave}
          onSave={onSave}
          smsCost={smsCost}
          smsBalance={smsQ.data?.sms_balance ?? null}
          view={history ? 'month' : 'today'}
          onView={(v) => (v === 'month' ? setHistory(true) : backToToday())}
          monthSheet={monthSheet}
          offDay={offDay}
        />
        {clashPopup}
      </View>
    );
  }

  // Phones: ⋯ › Past days opens the month sheet on its own screen, with a way back to today.
  return (
    <View className="flex-1" testID="attendance-screen">
      <ScrollView className="flex-1" contentContainerClassName="gap-3 p-4">
        <View className="flex-row items-center gap-2">
          <Button
            variant="ghost"
            icon={ChevronLeft}
            label="Today"
            onPress={backToToday}
            testID="att-back-today"
            className="-ml-2"
          />
          <Text size="sm" weight="semibold" numberOfLines={1} className="min-w-0 flex-1 text-right">
            {level !== null && section !== null ? label(level, section) : ''}
          </Text>
        </View>
        {monthSheet}
      </ScrollView>
    </View>
  );
}
