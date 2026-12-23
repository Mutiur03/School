/**
 * Results (mockup "School app results, phone to laptop"): pick an exam and a class, see whether
 * the results are published, then every student's GPA, grade and place, with failed and missing
 * subjects called out. Phones get a list and bottom sheets; tablets and laptops a table with a
 * "Summary / Marks by subject" switch (and a class or student panel on wide laptops).
 *
 * This file holds the state and builds the view (`ResultsV`) that PhoneResults and WideResults
 * draw; what the screens show is in ./view.ts. Grades, GPA and places come from
 * GET /api/marksheets/classes/:class/results; publishing is PATCH /api/exams/:id/visibility.
 *
 * Shared by admins (/results) and teachers (/teacher/results). Teachers only see the sections
 * they are class teacher of and can't publish; the server enforces the real scope.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { CalendarDays, ClipboardList, GraduationCap, Users, WifiOff } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage } from '@/features/admin/errors';
import { parseStoredClass } from '@/features/attendance/model';
import type { ClassRowView } from '@/features/marks/MarksEntryScreen';
import { MarksDialog } from '@/features/marks/MarksPopups';
import type { MessageView } from '@/features/marks/parts';
import { plural, shortClass, yearExams } from '@/features/marks/view';
import { useSessionSheet } from '@/features/marksheet/SessionMarksheetScreen';
import { useMarksheetStatus } from '@/features/results/MarksheetGenPanel';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { narrowSections, narrowYears } from '@/features/teacher/scope';
import { useClassScope } from '@/features/teacher/useClassScope';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import {
  genPanelView,
  isGenComplete,
  type ClassResultsStudent,
  type ClassResultsSubject,
  type Exam,
} from '@/lib/api';
import { openPdf, openRemote } from '@/lib/files/open-pdf';
import { pdfFileName } from '@/lib/files/pdf-name';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { asNumber, asString, useRememberedFilters } from '@/tenant/useRememberedFilters';
import { useTenantStorage } from '@/tenant/useTenantStorage';
import { examClasses, sessionYears } from './filters';
import { PhoneResults } from './PhoneResults';
import {
  gradeSpread,
  groupsOf,
  inGroup,
  missingLines,
  mostFailed,
  nothingEntered,
  resultChips,
  resultCounts,
  resultExamRow,
  resultRow,
  shownStudents,
  takenSubjects,
  statusView,
  studentMeta,
  studentNote,
  studentStats,
  subjectHighest,
  subjectLine,
  topStudents,
  yearLines,
  yearNote,
  yearStats,
  type NoteView,
  type ResultChip,
  type ResultCounts,
  type ResultExamRow,
  type ResultFilter,
  type ResultRowView,
  type ResultSort,
  type StatusView,
  type StatView,
  type SubjectLineView,
} from './view';
import { WideResults } from './WideResults';

const CURRENT_YEAR = new Date().getFullYear();
const TODAY = new Date().toISOString().slice(0, 10);

export interface DownloadView {
  key: 'sheet' | 'bundle';
  label: string;
  hint: string;
  onPress: () => void;
}

export interface StudentResultView {
  id: number;
  name: string;
  meta: string;
  /** Year-end exams: the "{Exam} exam / Whole year {year}" switch. */
  tabs: { key: 'exam' | 'year'; label: string }[] | null;
  tab: 'exam' | 'year';
  setTab: (t: 'exam' | 'year') => void;
  stats: StatView[];
  note: NoteView | null;
  lines: SubjectLineView[];
  /** The whole year is loading. */
  loading: boolean;
  error: string | null;
  primary: { label: string; icon: 'download' | 'edit'; onPress: () => void } | null;
  busy: boolean;
}

export interface GlanceView {
  /** "Annual · 38 of 42 with every mark" */
  sub: string;
  spread: ReturnType<typeof gradeSpread>;
  failed: ReturnType<typeof mostFailed>;
  top: { id: number; name: string; place: string; gpa: string }[];
}

/** Everything the phone and wide layouts draw. */
export interface ResultsV {
  teacher: boolean;
  /** Pickers are hidden (a teacher with no class). */
  noPickers: boolean;
  years: number[];
  year: number;
  exam: Exam | null;
  examRowsFor: (year: number) => { exam: Exam; view: ResultExamRow }[];
  pickExam: (year: number, name: string) => void;
  /** Bumped by "Pick an exam" to open the exam picker. */
  examPickSignal: number;
  cls: number | null;
  section: string;
  /** "Nine A" */
  classShort: string;
  classRows: ClassRowView[];
  classNote: string;
  pickClass: (cls: number, section: string) => void;
  groups: string[];
  group: string;
  setGroup: (g: string) => void;

  /** Shown in place of the list. */
  message: MessageView | null;
  loading: boolean;
  phoneStatus: StatusView | null;
  wideStatus: StatusView | null;
  /** Marksheets (then class bundles) of this exam being made. */
  genBar: { label: string; count: string; ratio: number } | null;
  counts: ResultCounts;
  chips: ResultChip[];
  filter: ResultFilter;
  setFilter: (f: ResultFilter) => void;
  search: string;
  setSearch: (q: string) => void;
  sort: ResultSort;
  setSort: (s: ResultSort) => void;
  rows: ResultRowView[];
  /** The students behind `rows` (the marks-by-subject table). */
  shown: ClassResultsStudent[];
  /** The class (or group) before chips and search: subject averages and ranks. */
  students: ClassResultsStudent[];
  /** The subjects the class (or group) takes. */
  subjects: ClassResultsSubject[];
  glance: GlanceView;

  student: StudentResultView | null;
  openStudent: (enrollmentId: number | null) => void;

  downloads: DownloadView[];
  /** "Annual 2026 · Nine A" */
  downloadTitle: string;
  publish: () => void;
  hide: () => void;
  toast: { text: string; busy: boolean } | null;
}

type Dialog = 'publish' | 'hide' | null;

export function ClassResultsScreen() {
  const { exams, marks, promotions } = useApi();
  const scope = useClassScope();
  const teacher = scope !== null;
  const unassigned = scope !== null && scope.years.length === 0;
  const { resolution } = useTenant();
  const appToast = useToast();
  const mobile = useBreakpoint() === 'mobile';
  const queryClient = useQueryClient();
  const navigate = useGuardedNavigate();
  const storage = useTenantStorage();
  const key = (...p: unknown[]) => privateQueryKey(resolution.tenantKey, ...p);
  const { label, realSections } = useSchoolClasses();

  const [year, setYear] = useState(() =>
    scope && scope.years.length && !scope.years.includes(CURRENT_YEAR)
      ? scope.years[0]!
      : CURRENT_YEAR,
  );
  const [examName, setExamName] = useState('');
  const [cls, setCls] = useState<number | null>(null);
  const [section, setSection] = useState('');
  const [group, setGroup] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilterState] = useState<ResultFilter>('all');
  const [sort, setSort] = useState<ResultSort>('roll');
  const [studentId, setStudentId] = useState<number | null>(null);
  const [tab, setTab] = useState<'exam' | 'year'>('exam');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<{ text: string; busy: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [justPublished, setJustPublished] = useState<number | null>(null);
  const [examPickSignal, setExamPickSignal] = useState(0);
  const inFlight = useRef(false);

  // Reopen on the last exam / class / group used here.
  useRememberedFilters(
    'class-results-filters',
    { year, exam: examName, cls, section, group },
    (v) => {
      const y = asNumber(v.year);
      if (y === undefined || (scope && !scope.years.includes(y))) return;
      setYear(y);
      setExamName(asString(v.exam) ?? '');
      setCls(asNumber(v.cls) ?? null);
      setSection(asString(v.section) ?? '');
      setGroup(asString(v.group) ?? '');
    },
  );

  const examsQ = useQuery({
    queryKey: key('exams'),
    queryFn: ({ signal }) => exams.list(signal),
    staleTime: 60_000,
  });

  /* ------------------------------------------------------------ pickers */

  const allExams = useMemo(() => examsQ.data ?? [], [examsQ.data]);
  const years = useMemo(
    () => narrowYears(sessionYears(allExams, CURRENT_YEAR, 3), scope, CURRENT_YEAR),
    [allExams, scope],
  );
  const examsOfYear = useMemo(() => yearExams(allExams, year), [allExams, year]);
  const exam = examsOfYear.find((e) => e.exam_name === examName) ?? null;

  // No exam yet (or a remembered one that was deleted): the latest one that has started.
  useEffect(() => {
    if (!examsQ.data || exam) return;
    const started = examsOfYear.filter((e) => e.start_date <= TODAY);
    setExamName((started[started.length - 1] ?? examsOfYear[0])?.exam_name ?? '');
  }, [examsQ.data, exam, examsOfYear]);

  const sectionsFor = useCallback(
    (c: number) => (scope ? narrowSections(realSections(c), scope, year, c) : [...realSections(c)]),
    [realSections, scope, year],
  );
  const examClassList = useMemo(() => {
    const list = exam ? examClasses(allExams, year, exam.exam_name) : [];
    if (!scope) return list;
    const mine = new Set(scope.classes(year));
    return list.filter((c) => mine.has(c));
  }, [allExams, year, exam, scope]);
  const classRows: ClassRowView[] = examClassList.map((c) => {
    const secs = sectionsFor(c);
    return {
      cls: c,
      label: label(c),
      note: secs.length ? plural(secs.length, 'section') : 'No sections',
      sections: secs,
    };
  });

  // Start on a class: the teacher's own, the one last used in Attendance, or the exam's first.
  const only = scope?.only(year) ?? null;
  useEffect(() => {
    if (cls !== null || !exam) return;
    if (only) {
      setCls(only.cls);
      setSection(only.section);
      return;
    }
    if (scope) {
      const first = scope.classes(year)[0];
      if (first !== undefined) setCls(first);
      return;
    }
    let alive = true;
    void storage
      .get('attendance-class')
      .then((raw) => {
        const c = parseStoredClass(raw, examClassList) ?? examClassList[0] ?? null;
        if (alive && c !== null) setCls((cur) => cur ?? c);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the exam, year or class changes
  }, [exam?.exam_name, year, only?.cls, cls]);

  // A class with sections always has one picked (places are per section).
  const sectionList = useMemo(() => (cls === null ? [] : sectionsFor(cls)), [cls, sectionsFor]);
  const hasSections = sectionList.length > 0;
  useEffect(() => {
    if (!hasSections || sectionList.includes(section)) return;
    setSection(sectionList[0]!);
  }, [hasSections, sectionList, section]);
  const sec = hasSections ? section : '';
  const sectionReady = !hasSections || sectionList.includes(section);

  const covers = exam !== null && cls !== null && exam.levels.includes(cls);
  const resultsQ = useQuery({
    queryKey: key('class-results', year, cls, examName, sec),
    queryFn: ({ signal }) =>
      marks.classResults({ cls: cls!, year, exam: examName, section: sec || undefined }, signal),
    enabled: covers && sectionReady && !unassigned,
  });

  /* ------------------------------------------------------------- toasts */

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (text: string, isBusy = false) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ text, busy: isBusy });
    toastTimer.current = setTimeout(() => setToast(null), isBusy ? 6000 : 4000);
  };
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  /** A new exam / class / group: back to the whole list. */
  const reset = () => {
    setFilterState('all');
    setSearch('');
    setStudentId(null);
    setTab('exam');
  };

  /* --------------------------------------------------------------- data */

  const all = useMemo(() => resultsQ.data?.students ?? [], [resultsQ.data]);
  const groups = useMemo(() => groupsOf(all), [all]);
  const groupOn = groups.includes(group) ? group : '';
  const students = useMemo(() => inGroup(all, groupOn), [all, groupOn]);
  const counts = resultCounts(students);
  const shown = shownStudents(students, { filter, search, sort });
  const rows = shown.map((s) => resultRow(s, sort));
  const highest = useMemo(() => subjectHighest(all), [all]);
  const classShort = cls === null ? '' : shortClass(label(cls, sec));
  const complete = counts.all - counts.missing;

  /* ----------------------------------------------------------- messages */

  /** Open Marks entry on this exam and class (and a subject that still needs marks). */
  const enterMarks = (subjectId?: number) => {
    if (cls === null) return;
    const saved = { year, examName, cls, section: sec, subjectId: subjectId ?? null };
    setStudentId(null);
    void storage
      .set('marks-entry-filters', JSON.stringify(saved))
      .catch(() => {})
      .finally(() => navigate(teacher ? '/teacher/marks' : '/marks'));
  };

  const retry = () => {
    void examsQ.refetch();
    if (covers) void resultsQ.refetch();
  };
  const grey = (
    icon: MessageView['icon'],
    title: string,
    text: string,
    button?: MessageView['button'],
  ): MessageView => ({ icon, tone: 'grey', title, text, button });

  let message: MessageView | null = null;
  let loading = false;
  if (unassigned) {
    message = grey(
      GraduationCap,
      'You’re not a class teacher yet',
      'Results open for the sections you are class teacher of. The head teacher can assign you one.',
    );
  } else if (examsQ.error || resultsQ.error) {
    message = {
      icon: WifiOff,
      tone: 'red',
      title: 'Couldn’t load results',
      text: 'Check the internet connection and try again.',
      button: { label: 'Try again', onPress: retry, testID: 'results-retry' },
    };
  } else if (examsQ.isPending) {
    loading = true;
  } else if (!examsOfYear.length) {
    message = grey(
      CalendarDays,
      `No exams set up for ${year}`,
      'Results show up here once this year’s exams are set up and marks are entered.',
      teacher ? undefined : { label: 'Go to Exam Setup', onPress: () => navigate('/exams') },
    );
  } else if (exam && cls !== null && !covers) {
    const levels = [...exam.levels].sort((a, b) => a - b).map((c) => label(c));
    message = grey(
      ClipboardList,
      `${classShort} doesn’t sit the ${exam.exam_name}`,
      `The ${exam.exam_name} ${year} is for ${levels.length ? levels.join(' and ') : 'no class yet'} only. Pick another exam or class.`,
      {
        label: 'Pick an exam',
        onPress: () => setExamPickSignal((n) => n + 1),
        testID: 'results-pick-exam',
      },
    );
  } else if (cls === null || !exam || !sectionReady || resultsQ.isPending) {
    loading = true;
  } else if (!all.length) {
    message = grey(
      Users,
      `No students in ${classShort} for ${year}`,
      'Results show up here once students are added to this class and their marks are entered.',
    );
  } else if (nothingEntered(all)) {
    message = grey(
      ClipboardList,
      `No marks for ${exam.exam_name} ${year} yet`,
      `Results show up here as soon as marks are entered for ${classShort}.`,
      { label: 'Enter marks', onPress: () => enterMarks(), testID: 'results-enter-marks' },
    );
  }
  const showList = !message && !loading;

  /* ------------------------------------------------------------- status */

  // Unpublished exams too: a download makes their PDFs on demand. The server reports zeros when
  // nothing runs, and the socket announces a start, so they need no idle polling.
  const genQ = useMarksheetStatus(exam?.id, { idlePoll: !!exam?.visible }).data;
  const gen = genQ && genQ.total > 0 && !isGenComplete(genQ) ? genPanelView(genQ) : null;
  const genBar = gen
    ? {
        label: gen.bundlesOnly ? 'Making class PDFs' : 'Making marksheets',
        count: gen.count.replace('/', ' of '),
        ratio: gen.percent / 100,
      }
    : null;
  const statusFor = (wide: boolean) =>
    exam && showList
      ? statusView({
          exam,
          teacher,
          justNow: justPublished === exam.id,
          complete,
          all: counts.all,
          classShort,
          wide,
        })
      : null;

  /* ---------------------------------------------------------- downloads */

  /** One download at a time; errors as toasts. */
  const run = async (name: string, fn: () => Promise<unknown>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(name);
    try {
      const r = await fn();
      if (r === 'unavailable') appToast.error("This device can't open the PDF.");
    } catch (e) {
      appToast.error(mutationErrorMessage(e, 'Couldn’t get the PDF. Try again.'));
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };
  const fileTag = `class-${cls}${sec}`;
  const summaryPdf = () =>
    run('sheet', () =>
      openPdf(
        () => marks.summaryPdf({ cls: cls!, year, exam: examName, section: sec || undefined }),
        pdfFileName([fileTag, 'results', examName, year]),
      ),
    );
  const bundle = () =>
    run('bundle', async () => {
      const r = await marks.bundle({ cls: cls!, year, exam: examName, section: sec || undefined });
      if ('queued' in r) {
        showToast(
          `Preparing the ${plural(all.length, 'marksheet')}. We’ll let you know here when they’re ready.`,
          true,
        );
        return 'opened';
      }
      return openRemote(async () => r.url, pdfFileName([fileTag, 'marksheets', examName, year]));
    });

  const downloads: DownloadView[] = showList
    ? [
        {
          key: 'sheet',
          label: `Result sheet for ${classShort}`,
          hint: 'One PDF: every student’s grades, GPA and position',
          onPress: () => void summaryPdf(),
        },
        {
          key: 'bundle',
          label: `All ${plural(all.length, 'marksheet')}`,
          hint: 'One PDF, a page per student',
          onPress: () => void bundle(),
        },
      ]
    : [];

  /* ------------------------------------------------------------ publish */

  const setVisible = async (visible: boolean) => {
    if (!exam || inFlight.current) return;
    const id = exam.id;
    const title = `${exam.exam_name} ${year}`;
    setDialog(null);
    inFlight.current = true;
    setBusy(visible ? 'publish' : 'hide');
    try {
      await exams.setVisibility(id, visible);
      setJustPublished(visible ? id : null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key('exams') }),
        queryClient.invalidateQueries({ queryKey: key('marksheet-gen-status', id) }),
      ]);
      showToast(visible ? `${title} results are published.` : `${title} results are hidden.`);
    } catch (e) {
      appToast.error(
        mutationErrorMessage(
          e,
          visible
            ? 'Couldn’t publish the results. Try again.'
            : 'Couldn’t hide the results. Try again.',
        ),
      );
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };

  /* ------------------------------------------------------------ student */

  const picked = studentId === null ? undefined : all.find((s) => s.enrollmentId === studentId);
  const yearEnd = !!exam?.is_year_end;
  const yearView = yearEnd && tab === 'year';
  const sessionQ = useSessionSheet(yearView && picked ? picked.studentId : null, year);
  let student: StudentResultView | null = null;
  if (picked && exam) {
    const m = yearView ? sessionQ.data : undefined;
    const firstMissing = picked.subjects.find((l) => l.mark === null)?.id;
    const examPdf = () =>
      run('student', () =>
        openPdf(
          () => marks.studentPdf({ studentId: picked.studentId, year, exam: examName }),
          pdfFileName(['marksheet', picked.studentId, examName, year]),
        ),
      );
    const yearPdf = () =>
      run('student', () =>
        openPdf(
          () => promotions.sessionPdf(picked.studentId, year),
          pdfFileName(['session-marksheet', picked.studentId, year]),
        ),
      );
    const sectionSize = all.filter((s) => s.section === picked.section).length;
    student = {
      id: picked.enrollmentId,
      name: picked.name,
      meta: studentMeta(picked, classShort),
      tabs: yearEnd
        ? [
            { key: 'exam', label: `${exam.exam_name} exam` },
            { key: 'year', label: `Whole year ${year}` },
          ]
        : null,
      tab: yearView ? 'year' : 'exam',
      setTab,
      stats: yearView ? (m ? yearStats(m) : []) : studentStats(picked, sectionSize),
      note: yearView ? (m ? yearNote(m) : null) : studentNote(picked),
      lines: yearView
        ? m
          ? yearLines(m)
          : []
        : picked.subjects.map((l) => subjectLine(l, highest)),
      loading: yearView && sessionQ.isPending,
      error: yearView && sessionQ.isError ? 'Couldn’t load the whole year. Try again.' : null,
      primary: yearView
        ? m
          ? { label: 'Marksheet PDF', icon: 'download', onPress: () => void yearPdf() }
          : null
        : picked.state === 'missing'
          ? { label: 'Enter marks', icon: 'edit', onPress: () => enterMarks(firstMissing) }
          : { label: 'Marksheet PDF', icon: 'download', onPress: () => void examPdf() },
      busy: busy === 'student',
    };
  }

  /* --------------------------------------------------------------- view */

  const busyToast: Record<string, string> = {
    sheet: `Making the result sheet for ${classShort}…`,
    bundle: 'Getting the marksheets…',
    student: 'Making the marksheet…',
    publish: 'Publishing results…',
    hide: 'Hiding results…',
  };

  const v: ResultsV = {
    teacher,
    noPickers: unassigned,
    years,
    year,
    exam,
    examRowsFor: (y) =>
      yearExams(allExams, y).map((e) => ({
        exam: e,
        view: resultExamRow(e, cls, (c) => label(c)),
      })),
    pickExam: (y, name) => {
      if (y === year && name === examName) return;
      setYear(y);
      setExamName(name);
      reset();
    },
    examPickSignal,
    cls,
    section: sec,
    classShort,
    classRows,
    classNote: scope
      ? 'You see the section you are class teacher of.'
      : exam
        ? `Classes in ${exam.exam_name} ${year}`
        : '',
    pickClass: (c, s) => {
      if (c === cls && s === sec) return;
      setCls(c);
      setSection(s);
      setGroup('');
      reset();
      void storage.set('attendance-class', String(c)).catch(() => {});
    },
    groups,
    group: groupOn,
    setGroup: (g) => {
      setGroup(g);
      reset();
    },
    message,
    loading,
    phoneStatus: statusFor(false),
    wideStatus: statusFor(true),
    genBar,
    counts,
    chips: resultChips(counts),
    filter,
    // Pressing the chip that is already on goes back to everyone.
    setFilter: (f) => setFilterState((cur) => (cur === f ? 'all' : f)),
    search,
    setSearch,
    sort,
    setSort,
    rows,
    shown,
    students,
    subjects: takenSubjects(resultsQ.data?.subjects ?? [], students),
    glance: {
      sub: `${exam?.exam_name ?? ''} · ${complete} of ${counts.all} with every mark`,
      spread: gradeSpread(students),
      failed: mostFailed(students),
      top: topStudents(students).map((s) => ({
        id: s.enrollmentId,
        name: s.name,
        place: String(s.position),
        gpa: s.gpa === null ? '—' : s.gpa.toFixed(2),
      })),
    },
    student,
    openStudent: (id) => {
      setStudentId(id);
      if (id === null) setTab('exam');
    },
    downloads,
    downloadTitle: exam ? `${exam.exam_name} ${year} · ${classShort}` : 'Downloads',
    publish: () => setDialog('publish'),
    hide: () => setDialog('hide'),
    toast: toast ?? (busy ? { text: busyToast[busy] ?? '', busy: true } : null),
  };

  const missing = missingLines(students);
  const examTitle = exam ? `${exam.exam_name} ${year}` : '';
  const popups: ReactNode = (
    <>
      <MarksDialog
        wide={!mobile}
        open={dialog === 'publish'}
        onClose={() => setDialog(null)}
        title={`Publish ${examTitle} results?`}
        text={`Students, parents and the school website will see ${exam?.exam_name ?? ''} results for every class, not just ${classShort}. Marksheets are made in the background.`}
        buttons={[
          {
            label: 'Publish results',
            primary: true,
            onPress: () => void setVisible(true),
            testID: 'results-publish-confirm',
          },
          ...(missing.length
            ? [
                {
                  label: 'Show missing marks',
                  onPress: () => {
                    setDialog(null);
                    setSearch('');
                    setFilterState('missing');
                  },
                  testID: 'results-show-missing',
                },
              ]
            : []),
          { label: 'Cancel', onPress: () => setDialog(null) },
        ]}
        testID="results-publish"
      >
        {missing.length ? (
          <View
            accessibilityRole="text"
            className="mt-3 gap-1.5 rounded-[12px] border border-[#fee685] bg-[#fffbeb] px-3 py-2.5"
          >
            <Text weight="semibold" className="text-sm leading-[19px] text-[#7b3306]">
              {`${plural(missing.length, 'student')} in ${classShort} still ${missing.length === 1 ? 'has' : 'have'} missing marks`}
            </Text>
            {missing.slice(0, 5).map((l) => (
              <Text key={l} className="text-[13px] leading-[18px] text-[#7b3306]">
                {l}
              </Text>
            ))}
            {missing.length > 5 ? (
              <Text className="text-[13px] leading-[18px] text-[#7b3306]">
                {`and ${plural(missing.length - 5, 'more student')}`}
              </Text>
            ) : null}
          </View>
        ) : null}
      </MarksDialog>
      <MarksDialog
        wide={!mobile}
        open={dialog === 'hide'}
        onClose={() => setDialog(null)}
        title={`Hide ${examTitle} results?`}
        text={`Students, parents and the website stop seeing ${exam?.exam_name ?? ''} results for every class. Marks stay as they are, and you can publish again any time.`}
        buttons={[
          {
            label: 'Hide results',
            danger: true,
            solid: true,
            onPress: () => void setVisible(false),
            testID: 'results-hide-confirm',
          },
          { label: 'Cancel', onPress: () => setDialog(null) },
        ]}
        testID="results-hide"
      />
    </>
  );

  return (
    <View className="flex-1 bg-white">
      {mobile ? <PhoneResults v={v} /> : <WideResults v={v} />}
      {popups}
    </View>
  );
}
