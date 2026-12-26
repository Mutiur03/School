/**
 * Marks entry (mockup "School app marks entry, phone to laptop"): pick an exam and a class, then
 * type one subject's marks for every student. Phones get a list with a docked save bar and a
 * "one by one" pad; tablets and laptops get a table with a floating save bar (and a subject /
 * student panel on wide laptops).
 *
 * This file holds the state and builds the view (`MarksV`) that PhoneMarks and WideMarks draw.
 * Rules for a mark (limits, empty = not entered) are in ./entry.ts, what the screens show in
 * ./view.ts, the pad's order in ./quick.ts.
 *
 * Shared by admins (/marks) and teachers (/teacher/marks). Teachers only see the classes and
 * sections they are class teacher of (session `levels`); the server enforces the real scope.
 * Live data: GET /api/exams/getExams, /api/subjects, /api/marks/roster, /api/marks; PUT /api/marks.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import {
  AlertTriangle,
  CalendarDays,
  ClipboardList,
  GraduationCap,
  Users,
  WifiOff,
} from '@/components/ui/icons';
import { mutationErrorMessage } from '@/features/admin/errors';
import { parseStoredClass } from '@/features/attendance/model';
import { examClasses, sessionYears } from '@/features/results/filters';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { narrowSections, narrowYears } from '@/features/teacher/scope';
import { useClassScope } from '@/features/teacher/useClassScope';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { isApiError, type Exam, type Subject } from '@/lib/api';
import { useGuardedNavigate, useLeaveGuard } from '@/navigation/LeaveGuard';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { asNumber, asString, useRememberedFilters } from '@/tenant/useRememberedFilters';
import { useTenantStorage } from '@/tenant/useTenantStorage';
import {
  buildSubmission,
  conflictCells,
  entrySubjects,
  savedMarks,
  scopeRoster,
  subjectConfigured,
  type Bases,
  type Draft,
  type MarkColumn,
} from './entry';
import { MarksDialog, MarksListPopup } from './MarksPopups';
import type { MessageView } from './parts';
import { PhoneMarks } from './PhoneMarks';
import {
  changedIds,
  chips,
  conflictText,
  entryColumns,
  examRow,
  filterRows,
  keepDraft,
  listCounts,
  markRow,
  overLines,
  plural,
  progressOf,
  publishedNote,
  resultsOut,
  saveNote,
  saveOutcome,
  savedProgress,
  scopeNote,
  shortClass,
  studentLines,
  studentMeta,
  subjectMeta,
  takers,
  yearExams,
  type ChipView,
  type ExamRowView,
  type ListCounts,
  type ListLine,
  type MarkFilter,
  type MarkRowView,
  type StudentSubjectLine,
  type SubjectProgress,
} from './view';
import { WideMarks } from './WideMarks';

const CURRENT_YEAR = new Date().getFullYear();
const TODAY = new Date().toISOString().slice(0, 10);

export interface ClassRowView {
  cls: number;
  /** "Class Nine" */
  label: string;
  /** "3 sections" / "No sections" */
  note: string;
  sections: string[];
}

export interface SubjectRowView {
  subject: Subject;
  meta: string;
  prog: SubjectProgress;
}

export interface StudentView {
  id: number;
  name: string;
  meta: string;
  /** "Half Yearly · 5 of 9 subjects entered" */
  count: string;
  lines: StudentSubjectLine[];
  /** Index in the open subject's list, for "Enter Bangla" (null: doesn't take it). */
  index: number | null;
}

export interface MenuItemView {
  label: string;
  hint: string;
  icon: 'pad' | 'limits' | 'results';
  onPress: () => void;
}

type Popup =
  | { kind: 'switch'; target: string; apply: () => void }
  | { kind: 'pub'; then: () => void }
  | { kind: 'cant'; lines: ListLine[] }
  | { kind: 'conflict' }
  | { kind: 'partial'; title: string; text: string; lines: ListLine[] }
  | { kind: 'failed'; text: string };

/** Everything the phone and wide layouts draw. */
export interface MarksV {
  teacher: boolean;
  /** Pickers are hidden (a teacher with no class). */
  noPickers: boolean;
  years: number[];
  year: number;
  exam: Exam | null;
  examRowsFor: (year: number) => { exam: Exam; view: ExamRowView }[];
  pickExam: (year: number, name: string) => void;
  /** Bumped by "Pick an exam" to open the exam picker. */
  examPickSignal: number;
  cls: number | null;
  section: string;
  /** "Nine A" */
  classShort: string;
  classRows: ClassRowView[];
  /** "Classes in Half Yearly" / the teacher's line. */
  classNote: string;
  pickClass: (cls: number, section: string) => void;

  subject: Subject | null;
  subjectMeta: string;
  subjectProg: SubjectProgress | null;
  subjects: SubjectRowView[];
  pickSubject: (id: number) => void;
  prevSubject: (() => void) | null;
  nextSubject: (() => void) | null;
  published: string | null;
  /** The subject bar shows (the list, or a subject without mark limits). */
  subjectBar: boolean;

  /** Shown in place of the list. */
  message: MessageView | null;
  loading: boolean;
  cols: MarkColumn[];
  /** Every row of the subject (one by one entry). */
  allRows: MarkRowView[];
  /** Rows left by the chip and the search. */
  rows: MarkRowView[];
  counts: ListCounts;
  chips: ChipView[];
  filter: MarkFilter;
  setFilter: (f: MarkFilter) => void;
  search: string;
  setSearch: (q: string) => void;
  scopeNote: string | null;
  setCell: (studentId: number, col: number, text: string) => void;

  unsaved: number;
  saving: boolean;
  saveNote: { text: string; danger: boolean };
  save: (after?: () => void) => void;
  discard: () => void;
  toast: string | null;

  student: StudentView | null;
  openStudent: (id: number | null) => void;

  quick: { open: boolean; start: number };
  /** `fromSheet`: wait for the sheet to close before the full-screen view opens. */
  openQuick: (start?: number, fromSheet?: boolean) => void;
  closeQuick: () => void;
  canQuick: boolean;

  menu: MenuItemView[];
  /** The pop-ups, drawn inside one by one entry while it is open (it covers the page). */
  popups: ReactNode;
}

export function MarksEntryScreen() {
  const { exams, subjects, marks } = useApi();
  const scope = useClassScope();
  const teacher = scope !== null;
  const unassigned = scope !== null && scope.years.length === 0;
  const { resolution } = useTenant();
  const mobile = useBreakpoint() === 'mobile';
  const queryClient = useQueryClient();
  const navigate = useGuardedNavigate();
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
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  // Only read for cells in the draft, and set again when a cell is typed anew: never cleared.
  const [bases, setBases] = useState<Bases>({});
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<MarkFilter>('all');
  const [saving, setSaving] = useState(false);
  const [popup, setPopup] = useState<Popup | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [studentId, setStudentId] = useState<number | null>(null);
  const [quick, setQuick] = useState({ open: false, start: 0 });
  const [examPickSignal, setExamPickSignal] = useState(0);

  // Reopen on the last exam / class / subject used here.
  useRememberedFilters('marks-entry-filters', { year, examName, cls, section, subjectId }, (v) => {
    const y = asNumber(v.year);
    if (y === undefined || (scope && !scope.years.includes(y))) return;
    setYear(y);
    setExamName(asString(v.examName) ?? '');
    setCls(asNumber(v.cls) ?? null);
    setSection(asString(v.section) ?? '');
    setSubjectId(asNumber(v.subjectId) ?? null);
  });

  const examsQ = useQuery({
    queryKey: key('exams'),
    queryFn: ({ signal }) => exams.list(signal),
    staleTime: 60_000,
  });
  const subjectsQ = useQuery({
    queryKey: key('subjects'),
    queryFn: ({ signal }) => subjects.list(signal),
    staleTime: 60_000,
  });
  const rosterQ = useQuery({
    queryKey: key('marks-roster', year, cls),
    queryFn: ({ signal }) => marks.roster({ cls: cls!, year }, signal),
    enabled: cls !== null && !unassigned,
  });
  const classMarksQ = useQuery({
    queryKey: key('class-marks', year, cls, examName),
    queryFn: ({ signal }) => marks.classMarks({ cls: cls!, year, exam: examName }, signal),
    enabled: cls !== null && !!examName && !unassigned,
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
  const storage = useTenantStorage();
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

  // A class with sections always has one picked.
  const sectionList = useMemo(() => (cls === null ? [] : sectionsFor(cls)), [cls, sectionsFor]);
  const hasSections = sectionList.length > 0;
  useEffect(() => {
    if (!hasSections || sectionList.includes(section)) return;
    setSection(sectionList[0]!);
  }, [hasSections, sectionList, section]);

  const subjectList = useMemo(
    () => (cls === null ? [] : entrySubjects(subjectsQ.data ?? [], cls, year, '')),
    [subjectsQ.data, cls, year],
  );
  const subject = subjectList.find((s) => s.id === subjectId) ?? subjectList[0] ?? null;

  /* --------------------------------------------------------------- rows */

  const roster = useMemo(() => rosterQ.data ?? [], [rosterQ.data]);
  const inSection = useMemo(
    () => scopeRoster(roster, { section: hasSections ? section : '', group: '' }),
    [roster, section, hasSections],
  );
  const students = useMemo(() => (subject ? takers(subject, inSection) : []), [subject, inSection]);
  const classMarkRows = useMemo(() => classMarksQ.data ?? [], [classMarksQ.data]);
  const saved = useMemo(
    () => (subject ? savedMarks(classMarkRows, subject.id) : {}),
    [classMarkRows, subject],
  );
  const changed = useMemo(
    () => (subject ? changedIds(subject, students, draft, saved) : new Set<number>()),
    [subject, students, draft, saved],
  );
  const conflicts = useMemo(
    () => (subject ? conflictCells(subject, students, draft, bases, saved) : []),
    [subject, students, draft, bases, saved],
  );
  const allRows = useMemo(
    () =>
      subject
        ? students.map((student) =>
            markRow({
              subject,
              student,
              draft,
              saved,
              changed,
              conflicts: conflicts.filter((c) => c.studentId === student.student_id),
            }),
          )
        : [],
    [subject, students, draft, saved, changed, conflicts],
  );
  const counts = listCounts(allRows);
  const rows = filterRows(allRows, filter, search);
  const unsaved = changed.size;
  const cols = subject ? entryColumns(subject) : [];

  const progress = useMemo(
    () => savedProgress(subjectList, inSection, classMarkRows),
    [subjectList, inSection, classMarkRows],
  );
  const subjectProg = subject ? progressOf(subject, counts.entered, allRows.length) : null;

  /* ------------------------------------------------------------- guards */

  useEffect(() => {
    if (Platform.OS !== 'web' || unsaved === 0 || typeof window === 'undefined') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [unsaved]);

  useLeaveGuard(unsaved > 0, {
    title: 'Leave without saving?',
    message: `${plural(unsaved, 'student')} ${unsaved === 1 ? 'has' : 'have'} marks you haven’t saved. They’re lost if you leave.`,
  });

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (text: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  };
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  /** Run a change of exam / class / subject, asking first when it would drop typed marks. */
  const change = (target: string, apply: () => void) => {
    const run = () => {
      apply();
      setDraft({});
      setFilter('all');
      setSearch('');
      setStudentId(null);
    };
    if (unsaved === 0) run();
    else setPopup({ kind: 'switch', target, apply: run });
  };

  /* --------------------------------------------------------------- save */

  const save = (after?: () => void, confirmed = false) => {
    if (!subject || saving || !exam) return;
    const sub = buildSubmission({ subject, students, draft, bases, saved, examName, year });
    if (sub.invalid.length) {
      setPopup({ kind: 'cant', lines: overLines(allRows) });
      return;
    }
    if (!sub.payload) return;
    if (conflicts.length) {
      setPopup({ kind: 'conflict' });
      return;
    }
    if (resultsOut(exam) && !confirmed) {
      setPopup({ kind: 'pub', then: () => save(after, true) });
      return;
    }
    const payload = sub.payload;
    const sent = sub.changed;
    const inQuick = quick.open;
    const nextTodo = allRows.find((r) => r.tone === 'empty');
    setSaving(true);
    void (async () => {
      try {
        const result = await marks.save(payload);
        const outcome = saveOutcome(result, subject, sent, students);
        await queryClient.invalidateQueries({ queryKey: key('class-marks') });
        if (outcome.kind === 'saved') {
          setDraft({});
          showToast(
            inQuick && nextTodo
              ? `Saved ${subject.name} marks for ${plural(sent, 'student')}. Carry on from roll ${nextTodo.roll}.`
              : outcome.toast,
          );
          after?.();
        } else if (outcome.kind === 'conflict') {
          // The refetch above brought the other values, so the popup can show them.
          setDraft((d) => keepDraft(d, outcome.keep));
          setPopup({ kind: 'conflict' });
          showToast('Some marks changed while you were saving. Check them, then save again.');
        } else {
          setDraft((d) => keepDraft(d, outcome.keep));
          setPopup({
            kind: 'partial',
            title: outcome.title,
            text: outcome.text,
            lines: outcome.lines,
          });
        }
      } catch (e) {
        const offline = isApiError(e) && e.isTransport;
        const why = offline
          ? 'No internet connection.'
          : mutationErrorMessage(e, 'The server didn’t save them.');
        setPopup({
          kind: 'failed',
          text: `${why} Your ${plural(sent, 'change')} ${sent === 1 ? 'is' : 'are'} still here, nothing was lost.`,
        });
      } finally {
        setSaving(false);
      }
    })();
  };

  /* ----------------------------------------------------------- messages */

  const goStudents = () => navigate(teacher ? '/teacher/students' : '/students');
  const goSubjects = () => navigate('/subjects');
  const classShort = cls === null ? '' : shortClass(label(cls, hasSections ? section : ''));
  const subjIndex = subject ? subjectList.findIndex((s) => s.id === subject.id) : -1;
  const pickSubject = (id: number) => {
    if (id === subject?.id) return;
    change(subjectList.find((s) => s.id === id)?.name ?? 'that subject', () => setSubjectId(id));
  };

  const error = examsQ.error ?? subjectsQ.error ?? rosterQ.error ?? classMarksQ.error;
  const retry = () => {
    void examsQ.refetch();
    void subjectsQ.refetch();
    if (cls !== null) void rosterQ.refetch();
    if (cls !== null && examName) void classMarksQ.refetch();
  };

  const grey = (
    icon: MessageView['icon'],
    title: string,
    text: string,
    button?: MessageView['button'],
  ): MessageView => ({ icon, tone: 'grey', title, text, button });

  let message: MessageView | null = null;
  let loading = false;
  let noLimits = false;
  if (unassigned) {
    message = grey(
      GraduationCap,
      'You’re not a class teacher yet',
      'Marks entry opens for the sections you are class teacher of. The head teacher can assign you one.',
    );
  } else if (error) {
    message = {
      icon: WifiOff,
      tone: 'red',
      title: 'Couldn’t load marks',
      text: 'Check the internet connection and try again. Nothing you typed is lost.',
      button: { label: 'Try again', onPress: retry, testID: 'marks-retry' },
    };
  } else if (examsQ.isPending) {
    loading = true;
  } else if (!examsOfYear.length) {
    message = grey(
      CalendarDays,
      `No exams set up for ${year}`,
      'Add this year’s exams on the Exam Setup page first. Marks are entered per exam.',
      teacher ? undefined : { label: 'Go to Exam Setup', onPress: () => navigate('/exams') },
    );
  } else if (exam && cls !== null && !exam.levels.includes(cls)) {
    const names = [...exam.levels].sort((a, b) => a - b).map((c) => label(c));
    message = grey(
      CalendarDays,
      `${classShort} doesn’t sit the ${exam.exam_name}`,
      `The ${exam.exam_name} ${year} is for ${names.length ? names.join(' and ') : 'no class yet'} only. Pick another exam or class.`,
      { label: 'Pick an exam', onPress: () => setExamPickSignal((n) => n + 1) },
    );
  } else if (cls === null || subjectsQ.isPending || rosterQ.isPending || classMarksQ.isPending) {
    loading = true;
  } else if (!inSection.length) {
    message = grey(
      Users,
      `No students in ${classShort} for ${year}`,
      'Marks open up once students are added to this class.',
      { label: 'Go to the student list', onPress: goStudents },
    );
  } else if (!subject) {
    message = grey(
      ClipboardList,
      `No subjects for ${shortClass(label(cls))} in ${year}`,
      'Add this class’s subjects on the Subjects page first, then come back here.',
      teacher ? undefined : { label: 'Go to Subjects', onPress: goSubjects },
    );
  } else if (!subjectConfigured(subject)) {
    noLimits = true;
    const next = subjectList.slice(subjIndex + 1).find(subjectConfigured);
    message = {
      icon: AlertTriangle,
      tone: 'amber',
      title: `${subject.name} has no mark limits yet`,
      text: teacher
        ? 'Marks can’t be entered until the admin sets the full marks for this subject. Other subjects are ready.'
        : 'Set its full marks (or CQ, MCQ and practical) on the Subjects page, then come back here.',
      button: teacher
        ? next
          ? { label: 'Next subject', onPress: () => pickSubject(next.id) }
          : undefined
        : { label: 'Set mark limits', onPress: goSubjects },
    };
  }

  /* ------------------------------------------------------------ student */

  const studentRow =
    studentId === null ? undefined : inSection.find((s) => s.student_id === studentId);
  let student: StudentView | null = null;
  if (studentRow && exam) {
    const current = allRows.find((r) => r.studentId === studentRow.student_id);
    const { lines, entered } = studentLines({
      student: studentRow,
      subjects: subjectList,
      saved: classMarkRows.find((r) => r.student_id === studentRow.student_id),
      currentId: subject?.id ?? null,
      currentTexts: current?.texts ?? null,
    });
    const index = allRows.findIndex((r) => r.studentId === studentRow.student_id);
    student = {
      id: studentRow.student_id,
      name: studentRow.name,
      meta: studentMeta(studentRow, classShort, subjectList),
      count: `${exam.exam_name} · ${entered} of ${lines.length} subjects entered`,
      lines,
      index: index >= 0 ? index : null,
    };
  }

  const firstTodo = Math.max(
    0,
    allRows.findIndex((r) => r.tone === 'empty'),
  );
  const canQuick = mobile && !message && !loading && allRows.length > 0;
  const openQuick = (start?: number, fromSheet = false) => {
    setStudentId(null);
    const open = () => setQuick({ open: true, start: start ?? firstTodo });
    if (fromSheet) setTimeout(open, 320);
    else open();
  };

  const v: MarksV = {
    teacher,
    noPickers: unassigned,
    years,
    year,
    exam,
    examRowsFor: (y) =>
      yearExams(allExams, y).map((e) => ({ exam: e, view: examRow(e, cls, (c) => label(c)) })),
    pickExam: (y, name) => {
      if (y === year && name === examName) return;
      change(name, () => {
        setYear(y);
        setExamName(name);
      });
    },
    examPickSignal,
    cls,
    section,
    classShort,
    classRows,
    classNote: scope
      ? `You are class teacher of ${scope.label(year) || 'no class'}. Ask the head teacher to add more.`
      : exam
        ? `Classes in ${exam.exam_name}`
        : '',
    pickClass: (c, s) => {
      if (c === cls && s === section) return;
      change(shortClass(label(c, s)), () => {
        setCls(c);
        setSection(s);
        setSubjectId(null);
        void storage.set('attendance-class', String(c)).catch(() => {});
      });
    },
    subject,
    subjectMeta: subject ? subjectMeta(subject) : '',
    subjectProg,
    subjects: subjectList.map((s) => ({
      subject: s,
      meta: subjectMeta(s),
      prog:
        s.id === subject?.id && subjectProg
          ? subjectProg
          : (progress.get(s.id) ?? progressOf(s, 0, 0)),
    })),
    pickSubject,
    prevSubject: subjIndex > 0 ? () => pickSubject(subjectList[subjIndex - 1]!.id) : null,
    nextSubject:
      subjIndex >= 0 && subjIndex < subjectList.length - 1
        ? () => pickSubject(subjectList[subjIndex + 1]!.id)
        : null,
    published: exam && resultsOut(exam) ? publishedNote(exam) : null,
    subjectBar: !!subject && !loading && (message === null || noLimits),
    message,
    loading,
    cols,
    allRows,
    rows,
    counts,
    chips: chips(counts, filter),
    filter,
    setFilter,
    search,
    setSearch,
    scopeNote: subject
      ? scopeNote(
          subject,
          students.length,
          students.filter((s) => s.fourth_subject_id === subject.id).length,
        )
      : null,
    setCell: (id, col, text) => {
      const field = cols[col]?.field;
      if (!field) return;
      if (draft[id]?.[field] === undefined) {
        setBases((b) => ({ ...b, [id]: { ...b[id], [field]: saved[id]?.[field] ?? null } }));
      }
      setDraft((d) => ({ ...d, [id]: { ...d[id], [field]: text } }));
    },
    unsaved,
    saving,
    saveNote: saveNote(counts, saving),
    save: (after) => save(after),
    discard: () => setDraft({}),
    toast,
    student,
    openStudent: setStudentId,
    quick,
    openQuick,
    closeQuick: () => setQuick((q) => ({ ...q, open: false })),
    canQuick,
    menu: [
      ...(canQuick
        ? [
            {
              label: 'Enter one student at a time',
              hint: 'Big number pad, roll by roll',
              icon: 'pad' as const,
              onPress: () => openQuick(undefined, true),
            },
          ]
        : []),
      ...(teacher
        ? []
        : [
            {
              label: 'Set mark limits',
              hint: 'Full marks, CQ, MCQ, practical on Subjects',
              icon: 'limits' as const,
              onPress: goSubjects,
            },
          ]),
      {
        label: 'View results',
        hint: classShort
          ? `Tabulation and marksheets for ${classShort}`
          : 'Tabulation and marksheets',
        icon: 'results' as const,
        onPress: () => navigate(teacher ? '/teacher/results' : '/results'),
      },
    ],
    popups: null,
  };

  const closePopup = () => setPopup(null);
  const take = <K extends Popup['kind']>(kind: K) => {
    const p = popup;
    setPopup(null);
    return p?.kind === kind ? (p as Extract<Popup, { kind: K }>) : null;
  };

  // Conflicts are settled one student at a time; the next one shows when this one is.
  const clash = conflicts.filter((c) => c.studentId === conflicts[0]?.studentId);
  const clashStudents = new Set(conflicts.map((c) => c.studentId)).size;
  const settle = (mine: boolean) => {
    const id = clash[0]?.studentId;
    if (id === undefined) return;
    if (mine) {
      const now = Object.fromEntries(clash.map((c) => [c.field, saved[id]?.[c.field] ?? null]));
      setBases((b) => ({ ...b, [id]: { ...b[id], ...now } }));
    } else {
      setDraft((d) => {
        const cells = { ...d[id] };
        for (const c of clash) delete cells[c.field];
        return { ...d, [id]: cells };
      });
    }
    if (clashStudents === 1) setPopup(null);
  };

  const popups = (
    <>
      <MarksDialog
        wide={!mobile}
        open={popup?.kind === 'conflict' && clash.length > 0}
        onClose={closePopup}
        title={`${clash[0]?.name ?? 'This student'}’s mark was changed`}
        text={`Someone else saved ${conflictText(clash, 'theirs')} while you were editing roll ${clash[0]?.roll ?? ''}. You typed ${conflictText(clash, 'mine')}.${clashStudents > 1 ? ` ${plural(clashStudents - 1, 'more student')} to check after this.` : ''} Nothing is overwritten until you press Save.`}
        buttons={[
          {
            label: `Keep ${conflictText(clash, 'theirs')}`,
            primary: true,
            onPress: () => settle(false),
            testID: 'marks-conflict-theirs',
          },
          {
            label: `Use ${conflictText(clash, 'mine')}`,
            onPress: () => settle(true),
            testID: 'marks-conflict-mine',
          },
          { label: 'Decide later', onPress: closePopup },
        ]}
        testID="marks-conflict"
      />
      <MarksDialog
        wide={!mobile}
        open={popup?.kind === 'switch'}
        onClose={closePopup}
        title={`Save ${subject?.name ?? 'these marks'} first?`}
        text={`${plural(unsaved, 'student')} ${unsaved === 1 ? 'has' : 'have'} marks you haven’t saved. Switching to ${popup?.kind === 'switch' ? popup.target : 'another'} without saving loses them.`}
        buttons={[
          {
            label: 'Save and switch',
            primary: true,
            onPress: () => {
              const p = take('switch');
              if (p) save(p.apply);
            },
            testID: 'marks-switch-save',
          },
          {
            label: 'Discard and switch',
            danger: true,
            onPress: () => take('switch')?.apply(),
            testID: 'marks-switch-discard',
          },
          { label: 'Keep editing', onPress: closePopup },
        ]}
        testID="marks-switch"
      />
      <MarksDialog
        wide={!mobile}
        open={popup?.kind === 'pub'}
        onClose={closePopup}
        title="Change published results?"
        text={`${exam?.exam_name ?? 'These'} ${year} results are already out. Saving updates the marksheets students, parents and the website see right away.`}
        buttons={[
          {
            label: 'Save and update results',
            primary: true,
            onPress: () => take('pub')?.then(),
            testID: 'marks-pub-save',
          },
          { label: 'Cancel', onPress: closePopup },
        ]}
        testID="marks-pub"
      />
      <MarksListPopup
        wide={!mobile}
        open={popup?.kind === 'cant'}
        onClose={closePopup}
        tone="red"
        icon={AlertTriangle}
        title={`${plural(counts.over, 'mark')} ${counts.over === 1 ? 'is' : 'are'} over the limit`}
        text="Nothing is saved yet. Fix these and save again."
        lines={popup?.kind === 'cant' ? popup.lines : []}
        buttons={[
          {
            label: 'Show them',
            primary: true,
            onPress: () => {
              setPopup(null);
              setQuick((q) => ({ ...q, open: false }));
              setSearch('');
              setFilter('over');
            },
            testID: 'marks-show-over',
          },
        ]}
        testID="marks-cant"
      />
      <MarksListPopup
        wide={!mobile}
        open={popup?.kind === 'partial'}
        onClose={closePopup}
        tone="amber"
        icon={AlertTriangle}
        title={popup?.kind === 'partial' ? popup.title : ''}
        text={popup?.kind === 'partial' ? popup.text : ''}
        lines={popup?.kind === 'partial' ? popup.lines : []}
        buttons={[{ label: 'OK', primary: true, onPress: closePopup }]}
        testID="marks-partial"
      />
      <MarksListPopup
        wide={!mobile}
        open={popup?.kind === 'failed'}
        onClose={closePopup}
        tone="red"
        icon={WifiOff}
        title="Marks not saved"
        text={popup?.kind === 'failed' ? popup.text : ''}
        lines={[]}
        buttons={[
          { label: 'Keep editing', onPress: closePopup },
          {
            label: 'Try again',
            primary: true,
            onPress: () => {
              setPopup(null);
              save(undefined, true);
            },
            testID: 'marks-retry-save',
          },
        ]}
        testID="marks-failed"
      />
    </>
  );
  v.popups = popups;

  return (
    <View className="flex-1 bg-white">
      {mobile ? <PhoneMarks v={v} /> : <WideMarks v={v} />}
      {mobile && quick.open ? null : popups}
    </View>
  );
}
