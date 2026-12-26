/**
 * Year-end promotion (mockup "Year-end promotion"): the session picker, a Download menu (all
 * session PDFs, the final result after choosing its columns) and ⋯ (Correct mistakes); three step
 * cards (pass / fail per year-end exam with pass rules, promote every class but the last, graduate
 * the last); and the students with result chips (All, Passed, Failed, Pending, Held, Changed by
 * hand), class and section pickers, merit, fails / allowed, the result menu (set by hand, hold,
 * reset to normal) and next year's section · roll. Phones split Steps and Students into tabs and
 * open a student in a sheet. Every promotion step is a dry run first; nothing is committed
 * without the confirm button.
 * Live data: /api/promotions/:year/*, /api/graduations/:year/*, /api/students, /api/exams,
 * /api/marksheets/students/:id/session, /api/marksheets/session.
 */
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import type { FinalResultColumnChoice, FinalResultSort } from '@school/shared-schemas';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { PageWidth, usePagePad } from '@/components/layout/PageWidth';
import { RowMenu } from '@/components/ui/RowMenu';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import {
  ArrowUp,
  ChevronDown,
  Download,
  Eye,
  FileText,
  GraduationCap,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
  Check,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { ScrollView } from '@/components/ui/ScrollView';
import { Stat, StatStrip } from '@/components/ui/StatStrip';
import { LoadingState, Notice } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage } from '@/features/admin/errors';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { CenterDialog } from '@/features/exams/parts';
import { LoadingRows, PickerButton } from '@/features/marks/parts';
import { CorrectionsDialog } from '@/features/promotion/CorrectionsDialog';
import { FinalResultDialog } from '@/features/promotion/FinalResultDialog';
import { SkippedStudents } from '@/features/promotion/SkippedStudents';
import { SessionMarksheetDialog } from '@/features/marksheet/SessionMarksheetScreen';
import {
  failsText,
  generateConfirmText,
  generateMessages,
  graduateLine,
  graduateMessage,
  holdConfirm,
  nextSecRoll,
  notReadyReason,
  pageSubtitle,
  passRulesSummary,
  placementText,
  planByClass,
  promoteLine,
  promoteMessages,
  promotionYears,
  resultChips,
  ruleEffect,
  rulesByClass,
  rulesSavedText,
  stepState,
  changeLabels,
  resetConfirm,
  retainFinalConfirm,
  giveRollsConfirm,
  classesReady,
  groupStatus,
  isRefreshing,
  resultGroups,
  type ResultChipKey,
  type ResultGroup,
  type StepTone,
} from '@/features/promotion/model';
import {
  ClassCards,
  ClassTable,
  ExamRow,
  MoreButton,
  NoteLine,
  Pill,
  ResultButton,
  ResultChips,
  StepButton,
  StepCard,
  StepNote,
  StudentCard,
  StudentRowWide,
  TableHead,
  Tile,
  type RowView,
} from '@/features/promotion/parts';
import { Segment } from '@/features/results/parts';
import { MarksheetRecreateLine } from '@/features/results/MarksheetGenPanel';
import { ListSheet, SheetButton } from '@/features/students/list/ListSheet';
import { PopOption, PopoverCard, usePopover } from '@/components/ui/Popover';
import { ActionRow } from '@/features/students/list/StudentDetails';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import {
  ENROLLMENT_STATUS_OPTIONS,
  type ChangedResult,
  clampMaxFailed,
  examsOfYear,
  yearEndGaps,
  type EnrollmentStatus,
  type GraduationPlan,
  type PassRule,
  type Placement,
  type PromotionPlan,
  type StudentRow,
} from '@/lib/api';
import { openPdf, openRemote, type OpenPdfResult } from '@/lib/files/open-pdf';
import { pdfFileName } from '@/lib/files/pdf-name';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { schoolInfoQuery } from '@/tenant/school-info-query';
import { useTenant } from '@/tenant/TenantProvider';
import {
  asNumber,
  asNumbers,
  asStrings,
  useRememberedFilters,
} from '@/tenant/useRememberedFilters';
import { usePullRefresh } from '@/hooks/usePullRefresh';

const CURRENT_YEAR = new Date().getFullYear();
const PAGE_SIZE = 50;
const INVALIDATE = [['students'], ['promotion-stats'], ['dashboard']] as const;

type Anchor = { x: number; y: number; w: number; h: number };
/** A popover opened from one of many buttons (the result pill on each row). */
const fixedPop = (anchor: Anchor | null, close: () => void) =>
  ({
    ref: { current: null },
    anchor,
    isOpen: anchor !== null,
    open: () => undefined,
    close,
    toggle: close,
  }) as unknown as ReturnType<typeof usePopover>;

function ResultBadge({ status }: { status: string }) {
  return (
    <Badge
      label={status || '—'}
      variant={status === 'Passed' ? 'default' : status === 'Failed' ? 'destructive' : 'secondary'}
    />
  );
}

function PreviewTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <View className="border-border overflow-hidden rounded-lg border">
      <View className="bg-muted border-border flex-row border-b px-3 py-2">
        {head.map((h, i) => (
          <Text
            key={h}
            size="xs"
            weight="semibold"
            className={cn('uppercase text-gray-700', i === 0 ? 'flex-[2]' : 'flex-1')}
          >
            {h}
          </Text>
        ))}
      </View>
      {rows.map((cells, r) => (
        <View key={r} className="border-border flex-row items-center border-b px-3 py-2">
          {cells.map((c, i) => (
            <View key={i} className={i === 0 ? 'flex-[2] pr-2' : 'flex-1'}>
              {typeof c === 'string' || typeof c === 'number' ? (
                <Text size="sm" tabular numberOfLines={1} weight={i === 0 ? 'medium' : 'regular'}>
                  {c}
                </Text>
              ) : (
                c
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export default function PromotionScreen() {
  const pull = usePullRefresh();
  const { promotions, students, exams, school } = useApi();
  const { classes: schoolClasses, label } = useSchoolClasses();
  // Every class but the last promotes (step 2); the last graduates (step 3); the first takes admissions.
  const promotionClasses = schoolClasses.slice(0, -1);
  const finalClass = schoolClasses.at(-1);
  const finalName = finalClass === undefined ? 'Final class' : label(finalClass);
  const entryName = schoolClasses[0] === undefined ? 'entry-class' : label(schoolClasses[0]);
  const classesText = (cs: readonly number[]) => cs.map((c) => label(c)).join(', ');
  const { resolution } = useTenant();
  const toast = useToast();
  const mobile = useBreakpoint() === 'mobile';
  const key = (...p: unknown[]) => privateQueryKey(resolution.tenantKey, ...p);

  const [year, setYear] = useState(CURRENT_YEAR);
  const [cls, setCls] = useState<number[]>([]);
  const [section, setSection] = useState<string[]>([]);
  const [result, setResult] = useState<ResultChipKey>('all');
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<'steps' | 'students'>('steps');
  const [resultMenu, setResultMenu] = useState<{ row: StudentRow; anchor: Anchor } | null>(null);
  const [sheetRow, setSheetRow] = useState<StudentRow | null>(null);
  const [draft, setDraft] = useState<EnrollmentStatus>('Passed');
  const [showMoves, setShowMoves] = useState(false);
  const [step1Open, setStep1Open] = useState(false);
  const [allExams, setAllExams] = useState(false);
  const [phoneMenu, setPhoneMenu] = useState(false);
  const resultRefs = useRef(new Map<number, View>());
  const sessionPop = usePopover();
  const downloadPop = usePopover();
  const morePop = usePopover();
  const classPop = usePopover();
  const sectionPop = usePopover();
  const [rulesDraft, setRulesDraft] = useState<PassRule[] | null>(null);
  // Group being generated (its classes only); null = dialog closed.
  const [confirmGenerate, setConfirmGenerate] = useState<ResultGroup | null>(null);
  const [holdTarget, setHoldTarget] = useState<StudentRow | null>(null);
  const [plan, setPlan] = useState<PromotionPlan | 'loading' | null>(null);
  const [gradPlan, setGradPlan] = useState<GraduationPlan | 'loading' | null>(null);
  const [overriding, setOverriding] = useState<number | null>(null);
  const [correctionsOpen, setCorrectionsOpen] = useState(false);
  const [statusChange, setStatusChange] = useState<{
    row: StudentRow;
    status: EnrollmentStatus;
    text: string;
  } | null>(null);
  /** Which "place the failed students" step waits for a confirm: entry-class rolls or final-class places. */
  const [placing, setPlacing] = useState<'entry' | 'final' | null>(null);
  const [resetTarget, setResetTarget] = useState<ChangedResult | null>(null);
  const [preview, setPreview] = useState<{ id: number; name: string } | null>(null);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  const [finalOpen, setFinalOpen] = useState(false);

  // Reopen on the last session year, class / section / group filters and page size.
  useRememberedFilters('promotion-filters', { year, cls, section }, (v) => {
    const y = asNumber(v.year);
    if (y !== undefined) setYear(y);
    setCls(asNumbers(v.cls) ?? []);
    setSection(asStrings(v.section) ?? []);
  });
  const pdfLock = useRef(false);

  const schoolName = useQuery({
    ...schoolInfoQuery(resolution.tenantKey, school),
    select: (info) => info.name,
  }).data;
  const examsQ = useQuery({
    queryKey: key('exams'),
    queryFn: ({ signal }) => exams.list(signal),
    staleTime: 60_000,
  });
  const statsQ = useQuery({
    queryKey: key('promotion-stats', year),
    queryFn: ({ signal }) => promotions.stats(year, signal),
    // The server refreshes outdated results within seconds; watch until it has.
    refetchInterval: (q) => (q.state.data?.result_classes.some(isRefreshing) ? 5_000 : false),
  });
  const refreshing = statsQ.data?.result_classes.some(isRefreshing) ?? false;
  const notReadyText = notReadyReason(statsQ.data, cls.length ? cls : undefined);
  const groups = resultGroups(statsQ.data);
  const changed = statsQ.data?.changed ?? [];
  const changedById = new Map(changed.map((c) => [c.enrollment_id, c]));
  const rulesQ = useQuery({
    queryKey: key('pass-rules', year),
    queryFn: ({ signal }) => promotions.passRules(year, signal),
  });
  const params = {
    year,
    page,
    limit: PAGE_SIZE,
    activeOnly: true, // inactive (TC'd) students are never part of results or promotion
    levels: cls.length ? cls : undefined,
    sections: section.length ? section : undefined,
    result: result === 'all' ? undefined : result,
    // Merit within each class, sorted and paged by the server (correct across pages).
    sort: 'merit' as const,
  };
  const studentsQ = useQuery({
    queryKey: key('students', 'promotion', params),
    queryFn: ({ signal }) => students.list(params, signal),
    placeholderData: (prev) => prev,
    refetchInterval: refreshing ? 5_000 : false,
  });

  const gaps = useMemo(
    () =>
      yearEndGaps(
        examsOfYear(examsQ.data ?? [], year),
        schoolClasses.length ? schoolClasses : undefined,
      ),
    [examsQ.data, year, schoolClasses],
  );
  const ready = gaps.length === 0;
  const rules = rulesQ.data ?? schoolClasses.map((c) => ({ class: c, max_failed: 0 }));
  const allowed = rulesByClass(rules);
  const st = stepState(statsQ.data);
  const rows = studentsQ.data?.rows ?? [];
  const meta = studentsQ.data?.meta;

  const blockIfNotReady = () => {
    if (ready) return false;
    toast.error(`Missing year-end exams for ${classesText(gaps)}`);
    return true;
  };
  const showMessages = (m: { success: string; errors: string[] }) => {
    toast.success(m.success);
    for (const e of m.errors) toast.error(e);
  };

  const generate = useAdminMutation({
    mutationFn: (classes: number[]) => promotions.generateResults(year, classes),
    invalidate: INVALIDATE,
    success: (o) => {
      showMessages(generateMessages(o));
      return null;
    },
    failure: 'Failed to generate result',
    onSuccess: () => setConfirmGenerate(null),
  });
  const saveRules = useAdminMutation({
    mutationFn: (r: PassRule[]) => promotions.savePassRules(year, r),
    invalidate: [['pass-rules'], ['students'], ['promotion-stats']],
    success: () => rulesSavedText(statsQ.data),
    failure: 'Could not save pass rules',
    onSuccess: () => setRulesDraft(null),
  });
  const override = useAdminMutation({
    mutationFn: (v: { row: StudentRow; status: EnrollmentStatus }) =>
      promotions.overrideStatus(year, v.row.enrollment_id!, v.status),
    invalidate: INVALIDATE,
    success: () => null,
    failure: 'Could not update status',
    onSuccess: (p, v) => {
      toast.success(`${v.row.name}: ${v.status}`);
      const line = p && placementText(p, year + 1);
      if (line) toast.success(line);
      setStatusChange(null);
    },
  });
  const reset = useAdminMutation({
    mutationFn: (c: ChangedResult) => promotions.resetResult(year, c.enrollment_id),
    invalidate: INVALIDATE,
    success: () => null,
    failure: 'Could not reset the result',
    onSuccess: (p) => {
      toast.success(`${p.name} is back to normal: ${p.status}.`);
      const line = placementText(p, year + 1);
      if (line) toast.success(line);
      setResetTarget(null);
    },
  });
  // Ask the server where the change puts the student next year; confirm only when it moves them.
  const checkPlacement = useMutation({
    mutationFn: (v: { row: StudentRow; status: EnrollmentStatus }) =>
      promotions.placement(year, v.row.enrollment_id!, v.status),
  });
  const holdM = useAdminMutation({
    mutationFn: (row: StudentRow) =>
      row.result_held
        ? promotions.release(year, [row.enrollment_id!])
        : promotions.hold(year, [row.enrollment_id!]),
    invalidate: INVALIDATE,
    success: () => null,
    failure: 'Could not update results',
    onSuccess: (_r, row) => {
      toast.success(row.result_held ? 'Results released' : 'Results held');
      setHoldTarget(null);
    },
  });
  const promote = useAdminMutation({
    mutationFn: (_: void) => promotions.promote(year),
    invalidate: INVALIDATE,
    success: (r) => {
      showMessages(promoteMessages(r));
      return null;
    },
    failure: 'Failed to promote students',
    onSuccess: () => setPlan(null),
  });
  const retained = useAdminMutation({
    mutationFn: (_: void) => promotions.assignRetained(year),
    invalidate: INVALIDATE,
    success: (r) => `${r.assigned} failed ${entryName} students got a ${r.newYear} roll`,
    failure: 'Failed to give rolls',
    onSuccess: () => setPlacing(null),
  });
  const retainClass10 = useAdminMutation({
    mutationFn: (_: void) => promotions.retainClass10(year),
    invalidate: INVALIDATE,
    success: (r) =>
      `${r.retained} failed ${finalName} students added to ${finalName} in ${r.newYear}`,
    failure: `Failed to retain ${finalName} students`,
    onSuccess: () => setPlacing(null),
  });
  const graduate = useAdminMutation({
    mutationFn: (_: void) => promotions.graduate(year),
    invalidate: INVALIDATE,
    success: graduateMessage,
    failure: `Failed to graduate ${finalName}`,
    onSuccess: () => setGradPlan(null),
  });
  const loadPlan = useMutation({
    mutationFn: () => promotions.plan(year),
    onSuccess: (p) => {
      if (p.summary.total === 0) {
        toast.error(`No students to promote for ${year}.`);
        setPlan(null);
      } else setPlan(p);
    },
    onError: (e) => {
      toast.error(mutationErrorMessage(e, 'Could not build promotion preview'));
      setPlan(null);
    },
  });
  const loadGradPlan = useMutation({
    mutationFn: () => promotions.graduationPlan(year),
    onSuccess: (p) => {
      if (p.summary.total === 0) {
        toast.error(`No active ${finalName} students for ${year}.`);
        setGradPlan(null);
      } else setGradPlan(p);
    },
    onError: (e) => {
      toast.error(mutationErrorMessage(e, 'Could not build graduation preview'));
      setGradPlan(null);
    },
  });

  const runPdf = async (label: string, open: () => Promise<OpenPdfResult>, fail: string) => {
    if (pdfLock.current) return;
    pdfLock.current = true;
    setPdfBusy(label);
    try {
      const r = await open();
      if (r === 'unavailable') toast.error("This device can't open the PDF.");
    } catch (e) {
      toast.error(mutationErrorMessage(e, fail));
    } finally {
      pdfLock.current = false;
      setPdfBusy(null);
    }
  };
  const pdf = (label: string, load: () => Promise<ArrayBuffer>, name: string, fail: string) =>
    runPdf(label, () => openPdf(load, name), fail);
  const sessionPdf = (row: StudentRow) =>
    void pdf(
      `s-${row.id}`,
      () => promotions.sessionPdf(row.id, year),
      pdfFileName(['session-marksheet', row.name, year]),
      'Failed to download session marksheet',
    );

  const setStatus = (row: StudentRow, status: EnrollmentStatus) => {
    if (!row.enrollment_id || row.status === status) return;
    setOverriding(row.enrollment_id);
    checkPlacement.mutate(
      { row, status },
      {
        onSuccess: (p: Placement) => {
          const text = placementText(p, year + 1);
          if (text) {
            setStatusChange({ row, status, text });
            setOverriding(null);
          } else {
            override.mutate({ row, status }, { onSettled: () => setOverriding(null) });
          }
        },
        onError: (e) => {
          toast.error(mutationErrorMessage(e, 'Could not check next-year placement'));
          setOverriding(null);
        },
      },
    );
  };

  const live = statsQ.data?.live_fail_counts;
  const short = (c: number) => label(c).replace(/^Class /, '');
  const range = (cs: readonly number[]) =>
    cs.length === 0
      ? ''
      : cs.length === 1
        ? label(cs[0]!)
        : `${label(cs[0]!)}–${short(cs.at(-1)!)}`;
  const contiguous = (cs: readonly number[]) => {
    const i = schoolClasses.indexOf(cs[0]!);
    return i >= 0 && cs.every((c, k) => schoolClasses[i + k] === c);
  };
  const classSpan = (cs: readonly number[]) =>
    cs.length > 2 && contiguous(cs) ? range(cs) : classesText(cs);
  const nextClass = (c: number) => schoolClasses[schoolClasses.indexOf(c) + 1];
  const changedOf = (r: StudentRow) =>
    r.enrollment_id ? changedById.get(r.enrollment_id) : undefined;
  const rowView = (r: StudentRow, roll: boolean): RowView => {
    const c = changedOf(r);
    const tags = c ? changeLabels(c).filter((l) => l !== 'Held') : [];
    const fails = failsText(r, allowed, live);
    const [n, max] = fails.split('/').map(Number);
    const nextCls = r.status === 'Passed' ? nextClass(r.class) : r.class;
    return {
      key: r.enrollment_id ?? r.id,
      merit: r.final_merit,
      name: r.name,
      place: `${label(r.class)} · ${r.section || '—'} · ${roll ? 'Roll ' : ''}${r.roll || '—'}`,
      fails,
      over: n !== undefined && max !== undefined && Number.isFinite(n) && n > max,
      status: r.result_held ? 'Held' : r.status || 'Pending',
      manual: tags[0] ? (tags[0].startsWith('Set ') ? 'Manual' : tags[0]) : null,
      next:
        nextSecRoll(r) === '—' || nextCls === undefined
          ? '—'
          : `${short(nextCls)} ${nextSecRoll(r)}`,
    };
  };
  const canSet = (r: StudentRow) =>
    !!r.enrollment_id &&
    !r.result_held &&
    (ENROLLMENT_STATUS_OPTIONS as readonly string[]).includes(r.status || 'Pending');

  const sections = (meta?.availableSections ?? []).filter(Boolean);
  const promoteBusy = loadPlan.isPending || promote.isPending;
  const gradBusy = loadGradPlan.isPending || graduate.isPending;
  const placingText =
    placing === 'entry'
      ? giveRollsConfirm(st.awaitingRoll, entryName, year)
      : placing === 'final'
        ? retainFinalConfirm(st.awaitingRetain, finalName, year)
        : null;
  const hold = holdTarget ? holdConfirm(holdTarget.name, holdTarget.result_held, year) : null;
  const planData = plan && plan !== 'loading' ? plan : null;
  const gradData = gradPlan && gradPlan !== 'loading' ? gradPlan : null;
  const moves = planData ? planByClass(planData) : [];
  const chips = resultChips(statsQ.data);
  const tablet = !useMinWidth('xl');
  const pad = usePagePad();
  const anyRows = (meta?.filtered ?? 0) > 0;
  const finalReady = classesReady(statsQ.data, cls.length ? cls : undefined);

  // ---- steps ----
  const genCount = groups.filter((g) => g.generated).length;
  const tone1: StepTone =
    groups.length > 0 && genCount === groups.length ? 'Done' : ready ? 'Ready' : 'Needs exam';
  const tone2: StepTone = st.promoted
    ? 'Done'
    : ready && classesReady(statsQ.data, promotionClasses)
      ? 'Ready'
      : 'Waiting';
  const tone3: StepTone =
    st.finalDone && (statsQ.data?.graduation.total ?? 0) > 0
      ? 'Done'
      : st.promoted &&
          ready &&
          classesReady(statsQ.data, finalClass === undefined ? [] : [finalClass])
        ? 'Ready'
        : 'Waiting';
  const line1 = groups.length
    ? `${genCount === groups.length ? `All ${groups.length}` : `${genCount} of ${groups.length}`} year-end exam${groups.length === 1 ? '' : 's'} generated.${mobile ? '' : ` Allowed failed subjects: ${passRulesSummary(rules)}.`}`
    : 'No year-end exam yet.';
  const warnOf = (g: ResultGroup) => !g.generated || (g.locked && g.outdated > 0);
  const examRow = (g: ResultGroup) => (
    <ExamRow
      key={g.examId}
      name={`${classSpan(g.classes)} · ${g.examName}`}
      note={groupStatus(g)}
      warn={warnOf(g)}
      right={
        <StepButton
          label={
            generate.isPending && confirmGenerate?.examId === g.examId
              ? 'Generating…'
              : g.generated
                ? 'Regenerate'
                : 'Generate'
          }
          icon={RefreshCw}
          primary={!g.generated}
          disabled={generate.isPending}
          onPress={() => setConfirmGenerate(g)}
          testID={`generate-pass-fail-${g.examId}`}
        />
      }
    />
  );
  const rulesButton = (
    <StepButton
      label="Pass rules"
      icon={SlidersHorizontal}
      onPress={() => setRulesDraft(rules.map((r) => ({ ...r })))}
      testID="pass-rules"
    />
  );
  const openPromote = () => {
    if (blockIfNotReady()) return;
    setShowMoves(false);
    setPlan('loading');
    loadPlan.mutate();
  };
  const openGraduate = () => {
    if (blockIfNotReady()) return;
    setGradPlan('loading');
    loadGradPlan.mutate();
  };
  const phone = mobile;
  const step1 = (grow?: boolean) => {
    const rowsShown = phone && !allExams ? groups.filter(warnOf) : groups;
    return (
      <StepCard
        n={1}
        title="Pass / fail"
        tone={tone1}
        line={line1}
        phone={phone}
        grow={grow}
        testID="promotion-step-1"
        buttons={
          <>
            {phone && groups.length ? (
              <StepButton
                label={allExams ? 'Hide exams' : `Exams (${groups.length})`}
                icon={ChevronDown}
                onPress={() => setAllExams((o) => !o)}
              />
            ) : null}
            {rulesButton}
          </>
        }
      >
        {rowsShown.map(examRow)}
      </StepCard>
    );
  };
  const step2 = (grow?: boolean) => (
    <StepCard
      n={2}
      title={`Promote ${range(promotionClasses)}${phone ? '' : ` → ${year + 1}`}`}
      tone={tone2}
      line={promoteLine(statsQ.data, phone)}
      phone={phone}
      grow={grow}
      testID="promotion-step-2"
      buttons={
        <StepButton
          label={promoteBusy ? 'Working…' : st.promoted ? 'Review again' : 'Review and promote'}
          icon={st.promoted ? Eye : ArrowUp}
          primary={!st.promoted}
          full={phone}
          disabled={promoteBusy || !ready || !classesReady(statsQ.data, promotionClasses)}
          onPress={openPromote}
          testID="review-promote"
        />
      }
    >
      {!st.promoted && !phone ? (
        <StepNote text="New rolls go by merit, sections in turn. Nothing changes until you confirm." />
      ) : null}
      {st.promoted && (statsQ.data?.unplaced ?? 0) > 0 ? (
        <NoteLine
          tone="warn"
          title={`${statsQ.data?.unplaced} results changed since promotion.`}
          text="Review and promote again to place them."
        />
      ) : null}
      {st.awaitingRoll > 0 ? (
        <ExamRow
          name={`${st.awaitingRoll} failed ${entryName} student${st.awaitingRoll === 1 ? ' waits' : 's wait'} for a roll`}
          note={`They repeat ${entryName} in ${year + 1}. Import the new ${entryName} admissions first, then give rolls: they are numbered after the new students.`}
          warn
          right={
            <StepButton
              label={retained.isPending ? 'Giving…' : 'Give rolls'}
              icon={Check}
              primary
              disabled={retained.isPending}
              onPress={() => setPlacing('entry')}
              testID="give-rolls"
            />
          }
        />
      ) : null}
    </StepCard>
  );
  const step3 = (grow?: boolean) => (
    <StepCard
      n={3}
      title={`Graduate ${finalName}`}
      tone={tone3}
      line={graduateLine(statsQ.data, year + 1)}
      phone={phone}
      grow={grow}
      testID="promotion-step-3"
      buttons={
        <StepButton
          label={gradBusy ? 'Working…' : 'Review and graduate'}
          icon={GraduationCap}
          primary={tone3 === 'Ready'}
          full={phone}
          disabled={
            gradBusy ||
            !ready ||
            !classesReady(statsQ.data, finalClass === undefined ? [] : [finalClass])
          }
          onPress={openGraduate}
          testID="review-graduate"
        />
      }
    >
      {!phone && tone3 !== 'Done' ? (
        <StepNote
          text={`Held students stay in ${finalName} until you retain them, so you can still pass some first.`}
        />
      ) : null}
      {st.finalDone && st.awaitingRetain > 0 ? (
        <ExamRow
          name={`${st.awaitingRetain} failed ${finalName} student${st.awaitingRetain === 1 ? '' : 's'} are held`}
          note={`Retain them to give them a ${finalName} place in ${year + 1}`}
          warn
          right={
            <StepButton
              label={retainClass10.isPending ? 'Retaining…' : 'Retain failed'}
              primary
              disabled={retainClass10.isPending}
              onPress={() => setPlacing('final')}
            />
          }
        />
      ) : null}
    </StepCard>
  );
  const notices = (
    <>
      {!ready && examsQ.data ? (
        <NoteLine
          tone="warn"
          title={`No year-end exam for ${classesText(gaps)}.`}
          text="Pass/fail and promotion need one for each class. Add it in Exams."
        />
      ) : null}
      {statsQ.isError && !statsQ.data ? (
        <NoteLine
          tone="error"
          title="Couldn't load the promotion steps."
          text="Check the connection and try again."
        >
          <View className="flex-row">
            <StepButton label="Try again" icon={RefreshCw} onPress={() => void statsQ.refetch()} />
          </View>
        </NoteLine>
      ) : null}
    </>
  );
  const recreate = groups
    .filter((g) => g.partly)
    .map((g) => (
      <MarksheetRecreateLine
        key={g.examId}
        examId={g.examId}
        name={`${classesText(g.classes)}`}
        watch={refreshing}
      />
    ));

  // ---- menus ----
  const sessionText = `${year} → ${year + 1}`;
  const pdfAll = () =>
    void runPdf(
      'all',
      async () => {
        const r = await promotions.allSessionPdf(year);
        if ('queued' in r) {
          toast.success("Preparing all session marksheets. We'll notify you when they're ready.");
          return 'opened';
        }
        return openRemote(async () => r.url, pdfFileName(['session-marksheets', year]));
      },
      'Failed to download all marksheets',
    );
  const pdfFinal = (columns: FinalResultColumnChoice[] | undefined, sort: FinalResultSort) =>
    pdf(
      'final-result',
      () => promotions.finalResultPdf(year, cls, columns, sort),
      pdfFileName(['final-result', year, ...(cls.length ? [`class-${cls.join('-')}`] : [])]),
      'Failed to download final result',
    );
  const finalScope = cls.length ? classesText([...cls].sort((a, b) => a - b)) : 'all classes';
  const downloads = [
    {
      id: 'all-pdfs',
      label: pdfBusy === 'all' ? 'Preparing…' : 'All session marksheets',
      hint: 'One PDF, every student this session',
      icon: Download,
      disabled: !anyRows || pdfBusy !== null,
      run: pdfAll,
    },
    {
      id: 'final-result',
      label: pdfBusy === 'final-result' ? 'Preparing…' : `Final result (${finalScope})…`,
      hint: notReadyText ? `Not ready: ${notReadyText}` : 'Choose the columns, then download',
      icon: FileText,
      disabled: !anyRows || pdfBusy !== null || !finalReady,
      run: () => setFinalOpen(true),
    },
  ];
  const correctItem = {
    id: 'correct',
    label: 'Correct mistakes',
    hint: 'Reset promotion, undo graduation, clear manual results',
    icon: Undo2,
  };
  const setFilter = (fn: () => void) => {
    fn();
    setPage(1);
  };

  const sessionPicker = (w?: number) => (
    <>
      <PickerButton
        ref={sessionPop.ref}
        label="Session"
        value={sessionText}
        onPress={sessionPop.toggle}
        testID="promotion-session"
        className={w ? undefined : 'w-full'}
      />
      <PopoverCard pop={sessionPop} width={w ?? 220} label="Session">
        {promotionYears(CURRENT_YEAR).map((y) => (
          <PopOption
            key={y}
            label={`${y} → ${y + 1}`}
            on={y === year}
            onPress={() => {
              sessionPop.close();
              setFilter(() => setYear(y));
            }}
          />
        ))}
      </PopoverCard>
    </>
  );
  const classValue =
    cls.length === 1 ? label(cls[0]!) : cls.length ? `${cls.length} classes` : 'All';
  const sectionValue =
    section.length === 1 ? section[0]! : section.length ? `${section.length}` : 'All';
  const pickers = (grow?: boolean) => (
    <>
      <View style={grow ? { flex: 1 } : { width: 150 }}>
        <PickerButton
          ref={classPop.ref}
          label="Class"
          value={classValue}
          onPress={classPop.toggle}
          testID="promotion-class"
        />
      </View>
      <View style={grow ? { flex: 1 } : { width: 120 }}>
        <PickerButton
          ref={sectionPop.ref}
          label="Section"
          value={sectionValue}
          onPress={sectionPop.toggle}
          disabled={!sections.length}
          testID="promotion-section"
        />
      </View>
      <PopoverCard pop={classPop} width={200} label="Class">
        <PopOption
          label="All classes"
          on={!cls.length}
          onPress={() => {
            classPop.close();
            setFilter(() => setCls([]));
          }}
        />
        {(meta?.availableClasses?.length ? meta.availableClasses : schoolClasses).map((c) => (
          <PopOption
            key={c}
            label={label(c)}
            on={cls.length === 1 && cls[0] === c}
            onPress={() => {
              classPop.close();
              setFilter(() => {
                setCls([c]);
                setSection([]);
              });
            }}
          />
        ))}
      </PopoverCard>
      <PopoverCard pop={sectionPop} width={160} align="right" label="Section">
        <PopOption
          label="All sections"
          on={!section.length}
          onPress={() => {
            sectionPop.close();
            setFilter(() => setSection([]));
          }}
        />
        {sections.map((s) => (
          <PopOption
            key={s}
            label={`Section ${s}`}
            on={section.length === 1 && section[0] === s}
            onPress={() => {
              sectionPop.close();
              setFilter(() => setSection([s]));
            }}
          />
        ))}
      </PopoverCard>
    </>
  );
  const chipRow = (
    <ResultChips chips={chips} value={result} onChange={(k) => setFilter(() => setResult(k))} />
  );
  const rowMenu = (r: StudentRow) => (
    <RowMenu
      title={r.name}
      items={[
        { icon: FileText, label: 'Marksheet PDF', onPress: () => sessionPdf(r) },
        ...(changedOf(r)
          ? [
              {
                icon: RotateCcw,
                label: 'Reset to normal',
                onPress: () => setResetTarget(changedOf(r)!),
              },
            ]
          : []),
        ...(r.status !== 'Graduated' && r.enrollment_id
          ? [
              {
                icon: r.result_held ? PlayCircle : PauseCircle,
                label: r.result_held ? 'Release result' : 'Hold result',
                onPress: () => setHoldTarget(r),
              },
            ]
          : []),
      ]}
    />
  );
  const openResult = (r: StudentRow) => {
    const node = resultRefs.current.get(r.enrollment_id ?? r.id);
    node?.measureInWindow((x, y, w, h) => setResultMenu({ row: r, anchor: { x, y, w, h } }));
  };
  const menuRow = resultMenu?.row ?? null;
  const footerText = meta
    ? meta.filtered === 0
      ? 'No students'
      : `${((meta.page - 1) * meta.limit + 1).toLocaleString()}–${Math.min(meta.page * meta.limit, meta.filtered).toLocaleString()} of ${meta.filtered.toLocaleString()}${cls.length === 1 ? ` in ${label(cls[0]!)}` : ''} · sorted by merit`
    : '';
  const pager = (
    <View className="flex-row items-center justify-between gap-2 px-4 py-2.5">
      <Text tabular className="min-w-0 flex-1 text-[13px] text-slate-500">
        {footerText}
      </Text>
      <View className="flex-row gap-1.5">
        <StepButton
          label="Previous"
          disabled={page <= 1 || studentsQ.isFetching}
          onPress={() => setPage((p) => Math.max(1, p - 1))}
        />
        <StepButton
          label="Next"
          disabled={page >= (meta?.totalPages ?? 1) || studentsQ.isFetching}
          onPress={() => setPage((p) => p + 1)}
          testID="promotion-next-page"
        />
      </View>
    </View>
  );
  const listState =
    studentsQ.isError && !studentsQ.data ? (
      <View className="p-3">
        <NoteLine
          tone="error"
          title="Couldn't load students."
          text="Check the connection and try again."
        >
          <View className="flex-row">
            <StepButton
              label="Try again"
              icon={RefreshCw}
              onPress={() => void studentsQ.refetch()}
            />
          </View>
        </NoteLine>
      </View>
    ) : studentsQ.isPending ? (
      <LoadingRows wide={!phone} />
    ) : rows.length === 0 ? (
      <Text className="px-4 py-8 text-center text-sm text-slate-500">
        No students match these filters.
      </Text>
    ) : null;

  const wideTable = (
    <View
      testID="promotion-students"
      className={cn(studentsQ.isFetching && !studentsQ.isPending && 'opacity-60')}
    >
      <TableHead compact={tablet} />
      {listState ??
        rows.map((r) => {
          const v = rowView(r, tablet);
          return (
            <StudentRowWide
              key={v.key}
              r={v}
              compact={tablet}
              onEye={() => setPreview({ id: r.id, name: r.name })}
              more={rowMenu(r)}
              result={
                <ResultButton
                  ref={(n) => {
                    if (n) resultRefs.current.set(v.key, n);
                  }}
                  name={r.name}
                  status={v.status}
                  disabled={!r.enrollment_id || overriding === r.enrollment_id}
                  onPress={() => openResult(r)}
                />
              }
            />
          );
        })}
    </View>
  );

  // ---- page ----
  const wide = (
    <ScrollView
      refreshControl={<RefreshControl {...pull} />}
      className="flex-1 bg-slate-50"
      contentContainerStyle={{ paddingBottom: 32 }}
    >
      <PageWidth inset={pad}>
        <View className="gap-4 pt-5" style={{ paddingHorizontal: pad }}>
          <View className="z-40 flex-row flex-wrap items-end gap-x-4 gap-y-3">
            <View className="min-w-[260px] flex-1">
              <Text weight="bold" accessibilityRole="header" className="text-[26px] leading-8">
                Year-end promotion
              </Text>
              <Text
                tabular
                accessibilityLiveRegion="polite"
                className="text-sm leading-5 text-slate-500"
              >
                {pageSubtitle(statsQ.data, year, range(schoolClasses))}
              </Text>
            </View>
            <View className="flex-row items-center gap-2">
              <View style={{ width: 180 }}>{sessionPicker(180)}</View>
              <Pressable
                ref={downloadPop.ref}
                testID="promotion-download"
                accessibilityRole="button"
                onPress={downloadPop.toggle}
                className="min-h-[52px] flex-row items-center gap-1.5 rounded-[12px] border border-slate-300 bg-white px-3.5 hover:bg-slate-50"
              >
                <Icon icon={Download} size={18} rawColor="#0f172a" />
                <Text weight="semibold" className="text-sm">
                  Download
                </Text>
                <Icon icon={ChevronDown} size={16} rawColor="#64748b" />
              </Pressable>
              <MoreButton
                ref={morePop.ref}
                label="More promotion actions"
                size={52}
                boxed
                onPress={morePop.toggle}
                testID="promotion-more"
              />
            </View>
          </View>
          {notices}
          {tablet ? (
            <View className="gap-3">
              {tone1 === 'Done' ? null : step1()}
              {step2()}
              {step3()}
              {tone1 === 'Done' ? (
                step1Open ? (
                  step1()
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: false }}
                    onPress={() => setStep1Open(true)}
                    testID="promotion-step-1-closed"
                    className="min-h-[52px] flex-row items-center justify-between rounded-[12px] border border-slate-300 bg-white px-4"
                  >
                    <View className="flex-row items-center gap-2.5">
                      <View className="h-6 w-6 items-center justify-center rounded-full bg-[#16a34a]">
                        <Icon icon={Check} size={14} rawColor="#ffffff" />
                      </View>
                      <Text weight="semibold" className="text-sm">
                        Step 1 · Pass / fail done
                      </Text>
                    </View>
                    <Icon icon={ChevronDown} size={18} rawColor="#64748b" />
                  </Pressable>
                )
              ) : null}
            </View>
          ) : (
            <View className="flex-row items-stretch gap-3">
              {step1(true)}
              {step2(true)}
              {step3(true)}
            </View>
          )}
          {recreate}
          <View
            accessibilityLabel="Students"
            className="overflow-hidden rounded-[12px] border border-slate-200 bg-white"
          >
            <View
              className={cn(
                'flex-row flex-wrap items-center gap-2 border-b border-slate-200',
                tablet ? 'px-3.5 py-3' : 'px-4 py-3.5',
              )}
            >
              {tablet ? null : (
                <Text weight="semibold" accessibilityRole="header" className="mr-2 text-base">
                  Students
                </Text>
              )}
              {chipRow}
              <View style={{ flex: 1 }} />
              {pickers()}
            </View>
            {wideTable}
            {pager}
          </View>
        </View>
      </PageWidth>
    </ScrollView>
  );

  const phoneView = (
    <View className="flex-1 bg-slate-50">
      <NavbarSlot
        more={{
          label: 'More promotion actions',
          onPress: () => setPhoneMenu(true),
          testID: 'promotion-more',
        }}
      />
      <Segment
        label="Promotion"
        className="mx-3 mt-2.5"
        items={[
          { key: 'steps', label: 'Steps' },
          { key: 'students', label: 'Students' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'steps' ? (
        <ScrollView
          refreshControl={<RefreshControl {...pull} />}
          className="flex-1"
          contentContainerClassName="gap-2.5 px-3 pb-8 pt-2.5"
        >
          <Text
            tabular
            accessibilityLiveRegion="polite"
            className="text-xs leading-4 text-slate-500"
          >
            {pageSubtitle(statsQ.data, year, range(schoolClasses))}
          </Text>
          {sessionPicker()}
          {notices}
          {step1()}
          {step2()}
          {step3()}
          {recreate}
        </ScrollView>
      ) : (
        <>
          <View className="flex-row gap-2 px-3 pt-2.5">{pickers(true)}</View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="max-h-[52px] grow-0"
            contentContainerClassName="items-center gap-1.5 px-3 pt-2.5"
          >
            {chipRow}
          </ScrollView>
          <ScrollView
            testID="promotion-students"
            refreshControl={<RefreshControl {...pull} />}
            className="flex-1"
            contentContainerClassName="gap-2 px-3 pb-6 pt-2.5"
          >
            {listState ??
              rows.map((r) => {
                const v = rowView(r, true);
                return (
                  <StudentCard
                    key={v.key}
                    r={v}
                    onPress={() => {
                      setDraft(((r.status || 'Pending') as EnrollmentStatus) ?? 'Pending');
                      setSheetRow(r);
                    }}
                  />
                );
              })}
            {rows.length ? <View className="-mx-4">{pager}</View> : null}
          </ScrollView>
        </>
      )}
    </View>
  );

  const sheetChanged = sheetRow ? changedOf(sheetRow) : undefined;
  const sheetView = sheetRow ? rowView(sheetRow, true) : null;

  return (
    <View className="flex-1">
      {phone ? phoneView : wide}

      {/* Wide: Download and ⋯ menus, and the result menu on a row. */}
      <PopoverCard pop={downloadPop} width={300} align="right" label="Download" role="menu">
        {downloads.map((d) => (
          <ActionRow
            key={d.id}
            tile={false}
            a={d}
            disabled={d.disabled}
            testID={`promotion-${d.id}`}
            onPress={() => {
              downloadPop.close();
              d.run();
            }}
          />
        ))}
      </PopoverCard>
      <PopoverCard
        pop={morePop}
        width={300}
        align="right"
        label="More promotion actions"
        role="menu"
      >
        <ActionRow
          tile={false}
          a={correctItem}
          testID="correct-mistakes"
          onPress={() => {
            morePop.close();
            setCorrectionsOpen(true);
          }}
        />
      </PopoverCard>
      <PopoverCard
        pop={fixedPop(resultMenu?.anchor ?? null, () => setResultMenu(null))}
        width={280}
        label={menuRow ? `Result of ${menuRow.name}` : 'Result'}
        role="menu"
      >
        {menuRow ? (
          <ScrollView testID="promotion-result-menu">
            <Text className="px-2 pb-2 pt-1 text-xs text-slate-500">
              {canSet(menuRow) ? 'Set result by hand' : 'Release the result to change it'}
            </Text>
            {ENROLLMENT_STATUS_OPTIONS.map((s) => {
              const on = (menuRow.status || 'Pending') === s;
              return (
                <Pressable
                  key={s}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: !canSet(menuRow) }}
                  disabled={!canSet(menuRow)}
                  onPress={() => {
                    setResultMenu(null);
                    setStatus(menuRow, s);
                  }}
                  className={cn(
                    'min-h-10 flex-row items-center gap-2 rounded-[8px] px-2.5 hover:bg-slate-50',
                    on && 'bg-slate-100',
                    !canSet(menuRow) && 'opacity-50',
                  )}
                >
                  <Pill text={s} />
                  <View style={{ flex: 1 }} />
                  {on ? <Icon icon={Check} size={16} rawColor="#0f172a" /> : null}
                </Pressable>
              );
            })}
            <View className="my-1.5 h-px bg-slate-200" />
            {menuRow.status !== 'Graduated' && menuRow.enrollment_id ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setResultMenu(null);
                  setHoldTarget(menuRow);
                }}
                className="min-h-10 flex-row items-center gap-2 rounded-[8px] px-2.5 hover:bg-slate-50"
              >
                <Pill text="Held" />
                <Text weight="medium" className="text-sm">
                  {menuRow.result_held ? 'Release result' : 'Hold result'}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={!changedOf(menuRow)}
              onPress={() => {
                setResultMenu(null);
                setResetTarget(changedOf(menuRow)!);
              }}
              className={cn(
                'min-h-10 flex-row items-center gap-2 rounded-[8px] px-2.5 hover:bg-slate-50',
                !changedOf(menuRow) && 'opacity-50',
              )}
            >
              <Icon icon={Undo2} size={16} rawColor="#475569" />
              <Text weight="medium" className="text-sm">
                Reset to normal
              </Text>
            </Pressable>
          </ScrollView>
        ) : null}
      </PopoverCard>

      <FinalResultDialog
        open={finalOpen}
        onClose={() => setFinalOpen(false)}
        year={year}
        scope={finalScope}
        classes={cls.length ? schoolClasses.filter((c) => cls.includes(c)) : schoolClasses}
        finalClass={finalClass}
        classText={(c) => label(c)}
        nextClassOf={(c) => schoolClasses[schoolClasses.indexOf(c) + 1]}
        examOf={(c) => statsQ.data?.result_classes.find((x) => x.class === c)?.exam_name}
        withheldIn={(c) => changed.some((x) => x.held && x.class === c)}
        school={schoolName ?? ''}
        busy={pdfBusy === 'final-result'}
        onDownload={pdfFinal}
      />

      {/* Phone: ⋯ sheet and one student's sheet. */}
      <ListSheet open={phoneMenu} onClose={() => setPhoneMenu(false)} title="Promotion">
        {[
          ...downloads,
          { ...correctItem, disabled: false, run: () => setCorrectionsOpen(true) },
        ].map((d) => (
          <ActionRow
            key={d.id}
            a={d}
            disabled={d.disabled}
            testID={d.id === 'correct' ? 'correct-mistakes' : `promotion-${d.id}`}
            onPress={() => {
              setPhoneMenu(false);
              d.run();
            }}
          />
        ))}
      </ListSheet>
      <ListSheet
        open={sheetRow !== null}
        onClose={() => setSheetRow(null)}
        testID="promotion-student-sheet"
        header={
          sheetRow && sheetView ? (
            <View className="gap-3">
              <View>
                <Text weight="bold" numberOfLines={2} className="text-[17px] uppercase">
                  {sheetRow.name}
                </Text>
                <Text tabular className="text-[13px] text-slate-500">
                  {`${sheetView.place} · Fails ${sheetView.fails.replace('/', ' of ')} allowed`}
                </Text>
              </View>
              {canSet(sheetRow) ? (
                <>
                  <Text weight="semibold" className="text-[13px] text-slate-600">
                    Result
                  </Text>
                  <Segment
                    label="Result"
                    items={ENROLLMENT_STATUS_OPTIONS.map((s) => ({ key: s, label: s }))}
                    value={draft}
                    onChange={setDraft}
                  />
                  {st.promoted && draft !== (sheetRow.status || 'Pending') ? (
                    <NoteLine
                      title="Already promoted."
                      text={`Saving checks where ${sheetRow.name} goes in ${year + 1} and asks you first if they move.`}
                    />
                  ) : null}
                </>
              ) : (
                <NoteLine
                  tone="warn"
                  title="Result held."
                  text="Release it to change pass or fail."
                />
              )}
            </View>
          ) : null
        }
        footer={
          sheetRow ? (
            <>
              <SheetButton grow label="Cancel" onPress={() => setSheetRow(null)} />
              <SheetButton
                grow
                primary
                label={canSet(sheetRow) ? `Set to ${draft}` : 'Done'}
                disabled={canSet(sheetRow) && draft === (sheetRow.status || 'Pending')}
                onPress={() => {
                  const r = sheetRow;
                  setSheetRow(null);
                  if (canSet(r)) setStatus(r, draft);
                }}
                testID="promotion-sheet-save"
              />
            </>
          ) : null
        }
      >
        {sheetRow ? (
          <View className="flex-row flex-wrap gap-2 pb-2">
            <StepButton
              label="Marksheet"
              icon={Eye}
              onPress={() => {
                const r = sheetRow;
                setSheetRow(null);
                setPreview({ id: r.id, name: r.name });
              }}
            />
            <StepButton label="PDF" icon={FileText} onPress={() => sessionPdf(sheetRow)} />
            {sheetRow.status !== 'Graduated' && sheetRow.enrollment_id ? (
              <StepButton
                label={sheetRow.result_held ? 'Release result' : 'Hold result'}
                onPress={() => {
                  const r = sheetRow;
                  setSheetRow(null);
                  setHoldTarget(r);
                }}
              />
            ) : null}
            {sheetChanged ? (
              <StepButton
                label="Reset to normal"
                icon={RotateCcw}
                onPress={() => {
                  setSheetRow(null);
                  setResetTarget(sheetChanged);
                }}
              />
            ) : null}
          </View>
        ) : null}
      </ListSheet>

      <ConfirmDialog
        open={confirmGenerate !== null}
        onClose={() => setConfirmGenerate(null)}
        busy={generate.isPending}
        tone="default"
        title={`Generate pass/fail — ${confirmGenerate ? classesText(confirmGenerate.classes) : ''}?`}
        message={generateConfirmText(year, rules, confirmGenerate ?? undefined)}
        confirmLabel="Generate"
        onConfirm={() => confirmGenerate && generate.mutate(confirmGenerate.classes)}
      />
      <ConfirmDialog
        open={placing !== null}
        onClose={() => setPlacing(null)}
        busy={retained.isPending || retainClass10.isPending}
        tone="default"
        title={placingText?.title}
        message={placingText?.message ?? ''}
        confirmLabel={placingText?.confirmLabel ?? 'OK'}
        onConfirm={() => (placing === 'entry' ? retained : retainClass10).mutate()}
      />
      <ConfirmDialog
        open={holdTarget !== null}
        onClose={() => setHoldTarget(null)}
        busy={holdM.isPending}
        tone="default"
        title={hold?.title}
        message={hold?.message ?? ''}
        confirmLabel={hold?.confirmLabel ?? 'OK'}
        onConfirm={() => holdTarget && holdM.mutate(holdTarget)}
      />
      <ConfirmDialog
        open={statusChange !== null}
        onClose={() => setStatusChange(null)}
        busy={override.isPending}
        tone="default"
        title={statusChange ? `Set ${statusChange.row.name} to ${statusChange.status}?` : undefined}
        message={
          statusChange
            ? `Promotion for ${year + 1} already ran.

${statusChange.text}`
            : ''
        }
        confirmLabel="Save"
        onConfirm={() => statusChange && override.mutate(statusChange)}
      />
      <ConfirmDialog
        open={resetTarget !== null}
        onClose={() => setResetTarget(null)}
        busy={reset.isPending}
        tone="default"
        title={resetTarget ? resetConfirm(resetTarget, year).title : undefined}
        message={resetTarget ? resetConfirm(resetTarget, year).message : ''}
        confirmLabel="Reset to normal"
        onConfirm={() => resetTarget && reset.mutate(resetTarget)}
      />
      <CorrectionsDialog
        year={year}
        open={correctionsOpen}
        onClose={() => setCorrectionsOpen(false)}
      />

      <Dialog
        open={rulesDraft !== null}
        onClose={() => (saveRules.isPending ? undefined : setRulesDraft(null))}
        title={`Pass rules · ${year}`}
        footer={
          <>
            <Button
              variant="outline"
              label="Cancel"
              onPress={() => setRulesDraft(null)}
              disabled={saveRules.isPending}
            />
            <Button
              label={saveRules.isPending ? 'Saving…' : 'Save rules'}
              disabled={saveRules.isPending}
              onPress={() => rulesDraft && saveRules.mutate(rulesDraft)}
            />
          </>
        }
      >
        <Text size="sm" color="mutedForeground">
          Allowed failed subjects per class. 0 = strict (any failed subject fails). A student passes
          when failed subjects ≤ this limit.
        </Text>
        <Text size="sm" color="mutedForeground">
          Saving recalculates pass/fail and merit for classes already generated, within a few
          seconds, and their marksheets are re-created. Classes past their result date stay final.
          Manual pass/fail overrides keep their status.
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {rulesDraft?.map((rule) => (
            <View
              key={rule.class}
              className="border-border min-w-[140px] flex-1 flex-row items-center justify-between gap-2 rounded-lg border px-2.5 py-2"
            >
              <Text size="sm" weight="medium">
                Class {rule.class}
              </Text>
              <Input
                value={String(rule.max_failed)}
                inputMode="numeric"
                keyboardType="number-pad"
                selectTextOnFocus
                maxLength={2}
                accessibilityLabel={`Allowed failed subjects for ${label(rule.class)}`}
                size="sm"
                stateIcon={false}
                className="w-14 text-center"
                onChangeText={(t) =>
                  setRulesDraft(
                    (prev) =>
                      prev?.map((r) =>
                        r.class === rule.class ? { ...r, max_failed: clampMaxFailed(t) } : r,
                      ) ?? null,
                  )
                }
              />
            </View>
          ))}
        </View>
        {statsQ.data?.result_classes.length ? (
          <View className="gap-1">
            <Text size="sm" weight="medium">
              Effect on results
            </Text>
            {[...statsQ.data.result_classes]
              .sort((a, b) => a.class - b.class)
              .map((c) => (
                <Text
                  key={c.class}
                  size="xs"
                  color={c.locked && c.generated ? 'destructive' : 'mutedForeground'}
                >
                  {`${label(c.class)} · ${ruleEffect(c)}`}
                </Text>
              ))}
          </View>
        ) : null}
      </Dialog>

      {phone ? (
        <ListSheet
          open={plan !== null}
          onClose={() => (promote.isPending ? undefined : setPlan(null))}
          title={`Promote to ${planData?.newYear ?? year + 1}?`}
          subtitle={`Session ${year} · ${range(promotionClasses)}`}
          testID="promotion-preview"
          footer={
            <SheetButton
              grow
              primary
              label={
                promote.isPending
                  ? 'Promoting…'
                  : `Promote ${planData?.summary.passed_promoted ?? ''} students`
              }
              disabled={!planData || promote.isPending}
              onPress={() => promote.mutate()}
              testID="confirm-promote"
            />
          }
        >
          {previewBody(true)}
        </ListSheet>
      ) : (
        <CenterDialog
          open={plan !== null}
          onClose={() => (promote.isPending ? undefined : setPlan(null))}
          width={820}
          title={`Promote to ${planData?.newYear ?? year + 1}?`}
          testID="promotion-preview"
          footer={
            <>
              <StepButton
                label="Cancel"
                onPress={() => setPlan(null)}
                disabled={promote.isPending}
              />
              <StepButton
                primary
                icon={ArrowUp}
                label={
                  promote.isPending
                    ? 'Promoting…'
                    : `Promote ${planData?.summary.passed_promoted ?? ''} students`
                }
                disabled={!planData || promote.isPending}
                onPress={() => promote.mutate()}
                testID="confirm-promote"
              />
            </>
          }
        >
          <View className="gap-3.5 px-5 py-4">{previewBody(false)}</View>
        </CenterDialog>
      )}

      <Dialog
        open={gradPlan !== null}
        onClose={() => (graduate.isPending ? undefined : setGradPlan(null))}
        title={`${gradData ? label(gradData.final_class) : finalName} graduation · ${gradData?.year ?? year} (batch ${gradData?.sscBatch ?? '…'})`}
        description={`Passed students are marked alumni (batch ${gradData?.sscBatch ?? '…'}, inactive). Failed students stay in ${gradData ? label(gradData.final_class) : finalName} for ${gradData?.newYear ?? year + 1} with new rolls.`}
        size="xl"
        footer={
          <>
            <Button
              variant="outline"
              label="Cancel"
              onPress={() => setGradPlan(null)}
              disabled={graduate.isPending}
            />
            <Button
              label={
                graduate.isPending
                  ? 'Graduating…'
                  : `Confirm graduation (batch ${gradData?.sscBatch ?? ''})`
              }
              disabled={!gradData || graduate.isPending}
              onPress={() => graduate.mutate()}
              testID="confirm-graduate"
            />
          </>
        }
      >
        {!gradData ? (
          <LoadingState label="Calculating graduation…" />
        ) : (
          <>
            <StatStrip>
              <Stat label={label(gradData.final_class)} value={gradData.summary.total} />
              <Stat label="Graduate" value={gradData.summary.graduates} dot="bg-sky-500" />
              <Stat label="Hold" value={gradData.summary.held} dot="bg-amber-500" />
            </StatStrip>
            <SkippedStudents students={gradData.skipped_students} action="graduated" />
            {gradData.summary.held > 0 ? (
              <Notice title="Held">
                {`${gradData.summary.held} student${gradData.summary.held === 1 ? '' : 's'} not passed stay in ${gradData.year} with no ${gradData.newYear} ${label(gradData.final_class)} place. Pass more of them if needed, then use Retain failed.`}
              </Notice>
            ) : null}
            <PreviewTable
              head={['Student', 'From', 'Result', 'Merit', 'Outcome']}
              rows={gradData.students.map((r) => [
                r.name,
                `${label(gradData.final_class, r.section)} · ${r.roll}`,
                <ResultBadge key="s" status={r.status} />,
                r.final_merit || '—',
                <View key="o" className="gap-0.5">
                  <Badge
                    label={r.action === 'graduate' ? 'Graduate' : 'Hold'}
                    variant={r.action === 'graduate' ? 'default' : 'secondary'}
                  />
                  {r.action === 'graduate' && r.ssc_batch ? (
                    <Text size="xs" color="mutedForeground" tabular>
                      {`Batch ${r.ssc_batch}`}
                    </Text>
                  ) : null}
                </View>,
              ])}
            />
          </>
        )}
      </Dialog>
      <SessionMarksheetDialog
        student={preview}
        year={Number(year)}
        onClose={() => setPreview(null)}
      />
    </View>
  );

  function previewBody(small: boolean) {
    if (!planData) return <LoadingState label="Working out who moves where…" />;
    const sum = planData.summary;
    return (
      <View className="gap-3.5">
        <View className="flex-row gap-2.5">
          {small ? null : (
            <Tile label={`Students in ${range(promotionClasses)}`} n={sum.total} color="#0f172a" />
          )}
          <Tile phone={small} label="Move up" n={sum.passed_promoted} color="#166534" />
          <Tile
            phone={small}
            label={small ? 'Stay' : 'Stay in class'}
            n={sum.failed_retained}
            color="#991b1b"
          />
          <Tile phone={small} label="Left out" n={sum.skipped} color="#92400e" />
        </View>
        {small ? (
          <ClassCards moves={moves} label={label} />
        ) : (
          <ClassTable moves={moves} label={label} />
        )}
        {sum.awaiting_roll > 0 ? (
          <NoteLine
            tone="warn"
            title={`${sum.awaiting_roll} failed ${label(sum.entry_class)} student${sum.awaiting_roll === 1 ? '' : 's'} wait for a roll.`}
            text={`They get one after you import the ${planData.newYear} ${label(sum.entry_class)} admissions, from Step 2 on this page.`}
          />
        ) : null}
        {sum.existing_next_year_enrollments > 0 ? (
          <NoteLine
            tone="warn"
            title={`${sum.existing_next_year_enrollments} enrollment${sum.existing_next_year_enrollments === 1 ? '' : 's'} in ${planData.newYear} already exist.`}
            text="Auto-promoted students are renumbered by merit; failed, manually set and late-released students keep their order after them. Only students moving to another class lose their old row."
          />
        ) : null}
        {sum.subjects_will_clone ? (
          <NoteLine
            title="Subjects"
            text={`for ${planData.newYear} will be copied from ${planData.year}, since ${planData.newYear} has none yet.`}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showMoves }}
          onPress={() => setShowMoves((o) => !o)}
          className="min-h-8 flex-row items-center gap-1.5 self-start"
          testID="promotion-show-moves"
        >
          <Icon icon={ChevronDown} size={16} rawColor="#1d4ed8" />
          <Text weight="semibold" className="text-sm text-[#1d4ed8]">
            {`${showMoves ? 'Hide' : 'Show'} who moves where (${planData.students.length} students)`}
          </Text>
        </Pressable>
        {showMoves ? (
          <>
            <SkippedStudents students={planData.skipped_students} action="promoted" />
            <PreviewTable
              head={['Student', 'From', 'Status', 'Merit', '→ Next year']}
              rows={planData.students.map((r) => [
                r.name,
                `${label(r.class, r.section)} · ${r.roll}`,
                <ResultBadge key="s" status={r.status} />,
                r.final_merit || '—',
                `${
                  r.new_roll === null
                    ? `${label(r.new_class, r.new_section)} · roll after admissions`
                    : `${label(r.new_class, r.new_section)} · ${r.new_roll}`
                }${r.locked ? ' · kept order' : ''}`,
              ])}
            />
          </>
        ) : null}
      </View>
    );
  }
}
