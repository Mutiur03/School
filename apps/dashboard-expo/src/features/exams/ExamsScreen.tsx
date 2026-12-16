/**
 * Exams (mockup artifact "Exams"): the session's exams with where each one stands (from its
 * dates), marks entered per class, routine and result PDFs, publish / hide, add and edit, copy
 * last year's exams, and delete. This file holds the state, data and pop-ups; PhoneExams and
 * WideExams draw the page.
 *
 * Live data: GET /api/exams, /api/exam-types, /api/marksheets/exams/:id/progress,
 * /api/exam-result-files; POST /api/exams (one or many); PUT /api/exams/:id, …/visibility;
 * DELETE /api/exams/:id; routine and result PDFs as before.
 */
import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { CalendarPlus, WifiOff } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { openStoredFile } from '@/features/admin/open-file';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { todayYmd } from '@/features/holidays/model';
import { MarksDialog, type PopupButton } from '@/features/marks/MarksPopups';
import type { MessageView } from '@/features/marks/parts';
import { plural, shortClass } from '@/features/marks/view';
import { useMarksheetStatus } from '@/features/results/MarksheetGenPanel';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { fileUrl } from '@/features/student/components';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useUploadPercent } from '@/hooks/useUploadPercent';
import {
  isQueueActive,
  yearEndGaps,
  type Exam,
  type ExamInput,
  type ExamResultFile,
  type ExamType,
  type PickedFile,
} from '@/lib/api';
import { examBody } from '@/lib/api/exams';
import { pickFiles } from '@/lib/files/pick-file';
import { pdfFileName } from '@/lib/files/pdf-name';
import { saveFile } from '@/lib/files/save-file';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { useTenantStorage } from '@/tenant/useTenantStorage';
import { createExamSchema } from '@school/shared-schemas';
import { emptyExamForm, examFormFrom, toExamInput, type ExamFormValues } from './model';
import { PhoneExams } from './PhoneExams';
import {
  bumpYear,
  classSpan,
  dm,
  dmy,
  examRange,
  examStage,
  progressView,
  sessionYearChoices,
  STAGE_ORDER,
  type ProgressView,
  type StageKey,
  type StageView,
} from './stage';
import { WideExams } from './WideExams';

const CURRENT_YEAR = new Date().getFullYear();
const PDF = 'application/pdf,.pdf';

export type ExamFilter = 'all' | StageKey;

export interface ExamRowV {
  e: Exam;
  title: string;
  st: StageView;
  p: ProgressView;
  /** The progress figures are loaded (an upcoming exam has none). */
  hasProgress: boolean;
  dates: string;
  classes: string;
  /** Phone card line under the dates. */
  line: string;
  pdfs: number;
  open: () => void;
}

export interface ChipV {
  key: ExamFilter;
  label: string;
  count: number;
  on: boolean;
  press: () => void;
}

export interface ClassRowV {
  cls: number | null;
  label: string;
  note: string;
  on: boolean;
  press: () => void;
}

export interface ResultsCardV {
  tone: 'published' | 'marks' | 'idle';
  title: string;
  text: string;
  button?: { label: string; press: () => void; primary: boolean };
  /** "Marksheets made 12 of 40" while they are being made. */
  bar?: { text: string; count: string; ratio: number };
}

export interface PdfRowV {
  cls: number;
  label: string;
  file: ExamResultFile | null;
  uploading: boolean;
  view: () => void;
  upload: () => void;
  remove: () => void;
}

export interface DetailV {
  e: Exam;
  title: string;
  st: StageView;
  dates: { l: string; v: string }[];
  classCount: string;
  classChips: string[];
  results: ResultsCardV;
  openResults: () => void;
  progressHead: string;
  progressRows: {
    cls: number;
    label: string;
    text: string;
    ratio: number;
    done: boolean;
    press: () => void;
  }[];
  routine: { name: string; note: string } | null;
  routineUploading: string | null;
  openRoutine: () => void;
  saveRoutine: () => void;
  uploadRoutine: () => void;
  removeRoutine: () => void;
  pdfText: string;
  pdfRows: PdfRowV[];
  openPdfs: () => void;
  edit: () => void;
  remove: () => void;
}

export interface FormV {
  title: string;
  save: string;
  saving: boolean;
  typeNote: string;
  years: { year: number; on: boolean; press: () => void }[];
  types: { t: ExamType; on: boolean; disabled: boolean; note: string; press: () => void }[];
  typesLoading: boolean;
  noTypes: boolean;
  typeErr?: string;
  classes: { cls: number; label: string; on: boolean; press: () => void }[];
  allLabel: string;
  toggleAll: () => void;
  clsErr?: string;
  clash?: string;
  dates: {
    k: 'start_date' | 'end_date' | 'result_date' | 'return_date';
    label: string;
    required: boolean;
    value: string;
    hint?: string;
    err?: string;
    set: (v: string) => void;
  }[];
  notes: { text: string; tone: 'blue' | 'amber' }[];
  submit: () => void;
  cancel: () => void;
}

export interface CopyV {
  title: string;
  note: string;
  rows: {
    key: number;
    name: string;
    ye: boolean;
    classes: string;
    dates: string;
    on: boolean;
    press: () => void;
  }[];
  button: string;
  canGo: boolean;
  busy: boolean;
  go: () => void;
  cancel: () => void;
}

export type Sheet = 'exam' | 'pdfs' | 'copy' | 'form' | 'classes' | null;

export interface ExamsV {
  year: number;
  years: number[];
  setYear: (y: number) => void;
  sub: string;
  loading: boolean;
  message: MessageView | null;
  list: ExamRowV[];
  shown: ExamRowV[];
  chips: ChipV[];
  clsLabel: string;
  clsRows: ClassRowV[];
  gapText: string | null;
  noMatch: string | null;
  clear: () => void;
  canCopy: boolean;
  prevYear: number;
  openAdd: () => void;
  /** Close the picked exam (the laptop panel). */
  closeExam: () => void;
  openCopy: () => void;
  sel: ExamRowV | null;
  detail: DetailV | null;
  sheet: Sheet;
  setSheet: (s: Sheet) => void;
  form: FormV | null;
  copy: CopyV;
  toast: { text: string; bad: boolean } | null;
  today: string;
}

type Dialog = 'pub' | 'hide' | 'del' | 'rmroutine' | 'rmpdf' | null;
type FormErrors = Partial<
  Record<'type' | 'levels' | 'start_date' | 'end_date' | 'result_date' | 'clash', string>
>;

/** Last part of a storage key: the routine's file name. */
const fileName = (key: string | null) => (key ? (key.split('/').pop() ?? key) : '');

export function ExamsScreen() {
  const { exams } = useApi();
  const { resolution } = useTenant();
  const key = (...p: unknown[]) => privateQueryKey(resolution.tenantKey, ...p);
  const wide = useBreakpoint() !== 'mobile';
  const appToast = useToast();
  const navigate = useGuardedNavigate();
  const storage = useTenantStorage();
  const pct = useUploadPercent();
  const { classes: schoolClasses, label } = useSchoolClasses();
  const short = (c: number) => shortClass(label(c));
  const today = todayYmd();

  const [year, setYearState] = useState(CURRENT_YEAR);
  const [filter, setFilter] = useState<ExamFilter>('all');
  const [cls, setCls] = useState<number | null>(null);
  const [selId, setSelId] = useState<number | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pdfCls, setPdfCls] = useState<number | null>(null);
  const [form, setForm] = useState<{
    editing: Exam | null;
    v: ExamFormValues;
    err: FormErrors;
  } | null>(null);
  const [copyOff, setCopyOff] = useState<ReadonlySet<number>>(new Set());
  const [toast, setToastState] = useState<{ text: string; bad: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (text: string, bad = false) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastState({ text, bad });
    toastTimer.current = setTimeout(() => setToastState(null), 4000);
  };

  const examsQ = useQuery({
    queryKey: key('exams'),
    queryFn: ({ signal }) => exams.list(signal),
    staleTime: 60_000,
  });
  const typesQ = useQuery({
    queryKey: key('exam-types'),
    queryFn: ({ signal }) => exams.types(signal),
    staleTime: 5 * 60_000,
  });
  const all = useMemo(() => examsQ.data ?? [], [examsQ.data]);
  const yearList = useMemo(
    () =>
      all
        .filter((e) => e.exam_year === year)
        .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id),
    [all, year],
  );
  const prevList = useMemo(
    () =>
      all
        .filter((e) => e.exam_year === year - 1)
        .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id),
    [all, year],
  );

  const progressQs = useQueries({
    queries: yearList.map((e) => ({
      queryKey: key('exam-progress', e.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => exams.progress(e.id, signal),
      enabled: e.start_date <= today,
      staleTime: 30_000,
    })),
  });
  const filesQs = useQueries({
    queries: yearList.map((e) => ({
      queryKey: key('exam-result-files', e.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => exams.resultFiles(e.id, signal),
      staleTime: 60_000,
    })),
  });

  const setYear = (y: number) => {
    setYearState(y);
    setFilter('all');
    setCls(null);
    setSelId(null);
    setCopyOff(new Set());
  };
  const openExam = (e: Exam) => {
    setSelId(e.id);
    // Wide laptops show it in the panel; phones and tablets open it.
    setSheet('exam');
  };

  /* -------------------------------------------------------------- rows */

  const rows: ExamRowV[] = yearList.map((e, i) => {
    const st = examStage(e, today);
    const pq = progressQs[i];
    const p = progressView(e.levels, pq?.data);
    const files = filesQs[i]?.data ?? [];
    const line =
      st.k === 'marks'
        ? `Marks: ${p.done.toLocaleString('en-US')} of ${p.all.toLocaleString('en-US')} students complete`
        : st.k === 'published'
          ? `Results out for ${plural(p.all, 'student')}`
          : st.k === 'upcoming'
            ? e.routine
              ? 'Routine uploaded'
              : 'No routine uploaded yet'
            : 'Marks can be entered as papers finish';
    return {
      e,
      title: `${e.exam_name} ${e.exam_year}`,
      st,
      p,
      hasProgress: !!pq?.data,
      dates: examRange(e),
      classes: classSpan(e.levels, short),
      line,
      pdfs: files.length,
      open: () => openExam(e),
    };
  });
  const counts: Record<ExamFilter, number> = {
    all: rows.length,
    upcoming: 0,
    running: 0,
    marks: 0,
    published: 0,
  };
  for (const r of rows) counts[r.st.k]++;
  const shown = rows.filter(
    (r) => (filter === 'all' || r.st.k === filter) && (cls === null || r.e.levels.includes(cls)),
  );
  const CHIP_LABEL: Record<ExamFilter, string> = {
    all: 'All',
    upcoming: 'Upcoming',
    running: 'Running',
    marks: 'Marks entry',
    published: 'Published',
  };
  const chips: ChipV[] = (['all', ...STAGE_ORDER] as ExamFilter[])
    .filter((k) => k === 'all' || counts[k] > 0 || filter === k)
    .map((k) => ({
      key: k,
      label: CHIP_LABEL[k],
      count: counts[k],
      on: filter === k,
      press: () => setFilter(k),
    }));
  const yearClasses = [...new Set(yearList.flatMap((e) => e.levels))].sort((a, b) => a - b);
  const clsChoices = schoolClasses.filter((c) => yearClasses.includes(c));
  const clsRows: ClassRowV[] = [null, ...clsChoices].map((c) => ({
    cls: c,
    label: c === null ? 'All classes' : label(c),
    note:
      c === null
        ? plural(yearList.length, 'exam')
        : `${plural(yearList.filter((e) => e.levels.includes(c)).length, 'exam')} in ${year}`,
    on: cls === c,
    press: () => {
      setCls(c);
      setSheet(null);
    },
  }));
  const gaps = yearEndGaps(yearList);
  const gapText = gaps.length
    ? `${classSpan(gaps, short).replace(/ only$/, '')} ${gaps.length === 1 ? 'has' : 'have'} exams in ${year} but no year-end exam. Pass/fail and promotion need one.`
    : null;
  const published = rows.filter((r) => r.st.k === 'published').length;
  const sub = examsQ.isPending
    ? 'Loading…'
    : rows.length
      ? `Session ${year} · ${plural(rows.length, 'exam')} · ${published.toLocaleString('en-US')} published`
      : `Session ${year} · no exams yet`;
  const clear = () => {
    setFilter('all');
    setCls(null);
  };
  const noMatch =
    rows.length > 0 && shown.length === 0
      ? `No ${filter === 'all' ? '' : `${CHIP_LABEL[filter].toLowerCase()} `}exams${cls !== null ? ` for ${label(cls)}` : ''} in ${year}`
      : null;

  let message: MessageView | null = null;
  if (examsQ.isError && !examsQ.data) {
    message = {
      icon: WifiOff,
      tone: 'red',
      title: 'Couldn’t load exams',
      text: 'Check the connection and try again.',
      button: { label: 'Try again', onPress: () => void examsQ.refetch(), testID: 'exams-retry' },
    };
  } else if (!examsQ.isPending && rows.length === 0) {
    message = {
      icon: CalendarPlus,
      tone: 'grey',
      title: `No exams in ${year} yet`,
      text: prevList.length
        ? 'Copy last year’s exams in one go, or add them one by one.'
        : 'Add the first exam of the session.',
    };
  }

  /* --------------------------------------------------------- mutations */

  const invalidate = [
    ['exams'],
    ['exam-progress'],
    ['class-marks'],
    ['dashboard'],
    ['marksheet-gen-status'],
  ] as const;
  const save = useAdminMutation({
    mutationFn: (v: { id: number | null; input: ExamInput }) =>
      v.id ? exams.update(v.id, v.input) : exams.create(v.input),
    invalidate,
    success: () => null,
    failure: form?.editing ? 'Couldn’t save the exam' : 'Couldn’t add the exam',
    onSuccess: (_r, v) => {
      setSheet(form?.editing ? 'exam' : null);
      setForm(null);
      showToast(v.id ? 'Changes saved.' : `Exam added to ${v.input.exam_year}.`);
    },
  });
  const copyMany = useAdminMutation({
    mutationFn: (inputs: ExamInput[]) => exams.createMany(inputs),
    invalidate,
    success: () => null,
    failure: 'Couldn’t copy the exams',
    onSuccess: (_r, inputs) => {
      setSheet(null);
      setCopyOff(new Set());
      showToast(`${plural(inputs.length, 'exam')} added to ${year}.`);
    },
  });
  const visibility = useAdminMutation({
    mutationFn: async (v: { e: Exam; visible: boolean }) => {
      await exams.setVisibility(v.e.id, v.visible);
      return v;
    },
    invalidate,
    success: () => null,
    failure: 'Couldn’t change who can see the results',
    onSuccess: (v) => {
      setDialog(null);
      showToast(
        v.visible
          ? `${v.e.exam_name} ${v.e.exam_year} results are published.`
          : `${v.e.exam_name} ${v.e.exam_year} results are hidden.`,
      );
    },
  });
  const remove = useAdminMutation({
    mutationFn: async (e: Exam) => {
      await exams.remove(e.id);
      return e;
    },
    invalidate,
    success: () => null,
    failure: 'Couldn’t delete the exam',
    onSuccess: (e) => {
      setDialog(null);
      setSheet(null);
      setSelId(null);
      showToast(`${e.exam_name} ${e.exam_year} is deleted.`);
    },
  });
  const routineUpload = useAdminMutation({
    mutationFn: (v: { id: number; file: PickedFile }) => exams.uploadRoutine(v.id, v.file),
    invalidate,
    success: () => null,
    failure: 'The routine didn’t upload',
    onSuccess: () => showToast('Routine uploaded.'),
  });
  const routineDelete = useAdminMutation({
    mutationFn: (id: number) => exams.removeRoutine(id),
    invalidate,
    success: () => null,
    failure: 'Couldn’t remove the routine',
    onSuccess: () => {
      setDialog(null);
      showToast('Routine removed.');
    },
  });
  const resultUpload = useAdminMutation({
    mutationFn: (v: { id: number; cls: number; file: PickedFile }) =>
      exams.uploadResultFile(v.id, v.cls, v.file),
    invalidate: [['exam-result-files']],
    success: () => null,
    failure: 'The result PDF didn’t upload',
    onSuccess: (_r, v) => showToast(`Result PDF added for ${label(v.cls)}.`),
  });
  const resultDelete = useAdminMutation({
    mutationFn: (v: { id: number; cls: number }) => exams.removeResultFile(v.id, v.cls),
    invalidate: [['exam-result-files']],
    success: () => null,
    failure: 'Couldn’t delete the result PDF',
    onSuccess: () => {
      setDialog(null);
      showToast('Result PDF deleted.');
    },
  });

  /** One PDF from the picker; anything else is turned away with a red toast. */
  const pickPdf = async (then: (f: PickedFile) => void, what: string) => {
    const files = await pickFiles(PDF).catch(() => [] as PickedFile[]);
    const f = files[0];
    if (!f) return;
    if (f.type !== 'application/pdf') {
      showToast(`The ${what} must be a PDF. ${f.name} was not uploaded.`, true);
      return;
    }
    then(f);
  };

  /* ------------------------------------------------------------ detail */

  // Nothing is open until an exam is picked, on every size.
  const selRow = rows.find((r) => r.e.id === selId) ?? null;
  const cur = selRow?.e ?? null;
  const curIdx = cur ? yearList.findIndex((e) => e.id === cur.id) : -1;
  const curFiles = curIdx >= 0 ? (filesQs[curIdx]?.data ?? []) : [];
  const gen = useMarksheetStatus(cur && cur.visible ? cur.id : undefined, { idlePoll: false }).data;

  /** Open Marks entry on this exam and class. */
  const enterMarks = (e: Exam, c: number | null) => {
    const saved = {
      year: e.exam_year,
      examName: e.exam_name,
      cls: c,
      section: '',
      subjectId: null,
    };
    void storage
      .set('marks-entry-filters', JSON.stringify(saved))
      .catch(() => {})
      .finally(() => navigate('/marks'));
  };
  const openResultsPage = (e: Exam) => {
    const saved = { year: e.exam_year, exam: e.exam_name, cls: null, section: '', group: '' };
    void storage
      .set('class-results-filters', JSON.stringify(saved))
      .catch(() => {})
      .finally(() => navigate('/results'));
  };
  const downloadRoutine = async (e: Exam) => {
    const url = fileUrl(e.routine);
    if (!url) return appToast.error('No file stored.');
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const r = await saveFile(
        await res.arrayBuffer(),
        pdfFileName(['routine', e.exam_name, e.exam_year]),
        'application/pdf',
      );
      if (r === 'unavailable') appToast.error('This device can’t save the file.');
    } catch {
      appToast.error('Couldn’t save the routine.');
    }
  };

  let detail: DetailV | null = null;
  if (selRow && cur) {
    const { st, p } = selRow;
    const isPub = st.k === 'published';
    const making = isPub && gen && isQueueActive(gen) ? gen : null;
    const results: ResultsCardV = isPub
      ? {
          tone: 'published',
          title: 'Results are published',
          text: making
            ? 'Students and parents can see them. Marksheets are being made.'
            : 'Students, parents and the website can see them.',
          button: { label: 'Hide', press: () => setDialog('hide'), primary: false },
          bar: making
            ? {
                text: 'Marksheets made',
                count: `${making.done.toLocaleString('en-US')} of ${making.total.toLocaleString('en-US')}`,
                ratio: making.total ? making.done / making.total : 0,
              }
            : undefined,
        }
      : st.k === 'marks'
        ? {
            tone: 'marks',
            title: 'Not published yet',
            text: p.complete
              ? 'Every mark is in. Publish when you are ready.'
              : `${plural(p.short.length, 'class is', 'classes are')} still missing marks. Result date ${dm(cur.result_date)}.`,
            button: { label: 'Publish', press: () => setDialog('pub'), primary: true },
          }
        : {
            tone: 'idle',
            title: 'Nothing to publish yet',
            text:
              st.k === 'upcoming'
                ? 'Results open for publishing once the exam is over.'
                : 'The exam is still running.',
          };
    const routineBusy =
      (routineUpload.isPending && routineUpload.variables?.id === cur.id) ||
      (routineDelete.isPending && routineDelete.variables === cur.id);
    detail = {
      e: cur,
      title: selRow.title,
      st,
      dates: [
        { l: 'Exam', v: `${dmy(cur.start_date)} – ${dmy(cur.end_date)}` },
        { l: 'Result date', v: dmy(cur.result_date) },
        { l: 'Marksheets back', v: cur.return_date ? dmy(cur.return_date) : 'Not set' },
      ],
      classCount: plural(cur.levels.length, 'class', 'classes'),
      classChips: cur.levels.map(short),
      results,
      openResults: () => openResultsPage(cur),
      progressHead:
        st.k === 'upcoming'
          ? 'No marks yet'
          : selRow.hasProgress
            ? `${p.done.toLocaleString('en-US')} of ${p.all.toLocaleString('en-US')} students have every mark`
            : 'Counting…',
      progressRows:
        st.k === 'upcoming'
          ? []
          : p.rows.map((r) => ({
              cls: r.cls,
              label: short(r.cls),
              text:
                r.done === r.all
                  ? `All ${r.all.toLocaleString('en-US')} students`
                  : `${r.done.toLocaleString('en-US')} of ${r.all.toLocaleString('en-US')} students`,
              ratio: r.ratio,
              done: r.all > 0 && r.done === r.all,
              press: () => enterMarks(cur, r.cls),
            })),
      routine: cur.routine
        ? { name: fileName(cur.routine), note: 'PDF · students see it on the website' }
        : null,
      routineUploading:
        routineUpload.isPending && routineUpload.variables?.id === cur.id
          ? pct === null
            ? 'Uploading…'
            : `Uploading ${pct}%`
          : null,
      openRoutine: () =>
        void openStoredFile(cur.routine).then((ok) => ok || appToast.error('No file stored.')),
      saveRoutine: () => void downloadRoutine(cur),
      uploadRoutine: () => {
        if (routineBusy) return;
        void pickPdf((file) => routineUpload.mutate({ id: cur.id, file }), 'routine');
      },
      removeRoutine: () => setDialog('rmroutine'),
      pdfText: curFiles.length
        ? `${curFiles.length.toLocaleString('en-US')} of ${plural(cur.levels.length, 'class', 'classes')} ${curFiles.length === 1 ? 'has' : 'have'} a result PDF`
        : 'No result PDFs',
      pdfRows: cur.levels.map((c) => {
        const file = curFiles.find((f) => f.class === c) ?? null;
        const uploading =
          resultUpload.isPending &&
          resultUpload.variables?.id === cur.id &&
          resultUpload.variables.cls === c;
        return {
          cls: c,
          label: label(c),
          file,
          uploading,
          view: () =>
            void openStoredFile(file?.key).then(
              (ok) => ok || appToast.error('Couldn’t open the result PDF.'),
            ),
          upload: () => {
            if (resultUpload.isPending) return;
            void pickPdf((f) => resultUpload.mutate({ id: cur.id, cls: c, file: f }), 'result');
          },
          remove: () => {
            setPdfCls(c);
            setDialog('rmpdf');
          },
        };
      }),
      openPdfs: () => setSheet('pdfs'),
      edit: () => openEdit(cur),
      remove: () => setDialog('del'),
    };
  }

  /* -------------------------------------------------------------- form */

  const types = typesQ.data ?? [];
  const openAdd = () => {
    const v = emptyExamForm(year);
    setForm({ editing: null, v, err: {} });
    setSheet('form');
  };
  function openEdit(e: Exam) {
    setForm({ editing: e, v: examFormFrom(e), err: {} });
    setSheet('form');
  }
  const closeForm = () => {
    const editing = form?.editing;
    setForm(null);
    setSheet(editing ? 'exam' : null);
  };

  let formV: FormV | null = null;
  if (form) {
    const { v, err, editing } = form;
    const set = (patch: Partial<ExamFormValues>) =>
      setForm({ editing, v: { ...v, ...patch }, err: {} });
    const sameYear = all.filter((x) => x.exam_year === v.exam_year && x.id !== editing?.id);
    const usedTypes = new Set(sameYear.map((x) => x.exam_type_id));
    const allOn = schoolClasses.length > 0 && schoolClasses.every((c) => v.levels.includes(c));
    const notes: FormV['notes'] = [];
    if (editing && editing.visible)
      notes.push({
        tone: 'blue',
        text: `${editing.exam_name} is published. Saving makes its marksheets again with the new dates.`,
      });
    if (editing)
      for (const c of editing.levels)
        if (!v.levels.includes(c))
          notes.push({
            tone: 'amber',
            text: `${label(c)} may have marks in ${editing.exam_name}. They stay saved, but ${short(c)} won’t be in this exam’s results.`,
          });
    const yearOpts = [
      ...new Set([CURRENT_YEAR + 1, CURRENT_YEAR, CURRENT_YEAR - 1, v.exam_year]),
    ].sort((a, b) => b - a);
    const submit = () => {
      const e: FormErrors = {};
      if (!v.exam_type_id) e.type = 'Pick an exam type';
      if (!v.levels.length) e.levels = 'Pick at least one class';
      if (!v.start_date) e.start_date = 'Pick the first day';
      if (!v.end_date) e.end_date = 'Pick the last day';
      else if (v.start_date && v.end_date < v.start_date)
        e.end_date = 'Must be on or after the first day';
      if (!v.result_date) e.result_date = 'Pick the result date';
      else if (v.end_date && v.result_date < v.end_date)
        e.result_date = 'Must be on or after the last exam day';
      const type = types.find((t) => t.id === v.exam_type_id);
      if (type?.is_year_end) {
        const clash = sameYear.find(
          (x) => x.is_year_end && x.levels.some((c) => v.levels.includes(c)),
        );
        if (clash) {
          const both = clash.levels.filter((c) => v.levels.includes(c));
          e.clash = `${clash.exam_name} ${v.exam_year} is already the year-end exam for ${classSpan(both, short).replace(/ only$/, '')}. A class can have only one year-end exam a session.`;
        }
      }
      if (Object.keys(e).length) {
        setForm({ editing, v, err: e });
        return;
      }
      const input = toExamInput(v);
      // Same schema the server checks; a mismatch here is a bug, not the user's mistake.
      const parsed = createExamSchema.safeParse(examBody(input));
      if (!parsed.success) {
        setForm({ editing, v, err: { type: parsed.error.issues[0]?.message ?? 'Invalid exam' } });
        return;
      }
      save.mutate({ id: editing?.id ?? null, input });
    };
    const field = (
      k: FormV['dates'][number]['k'],
      lbl: string,
      required: boolean,
      hint?: string,
    ): FormV['dates'][number] => ({
      k,
      label: lbl,
      required,
      value: v[k],
      hint,
      err: k === 'return_date' ? undefined : err[k],
      set: (x: string) => set({ [k]: x } as Partial<ExamFormValues>),
    });
    formV = {
      title: editing ? `Edit ${editing.exam_name} ${editing.exam_year}` : 'Add exam',
      save: save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Add exam',
      saving: save.isPending,
      typeNote: editing
        ? 'Changing the type renames the exam.'
        : 'Each exam type can be used once a session.',
      years: yearOpts.map((y) => ({
        year: y,
        on: v.exam_year === y,
        press: () => set({ exam_year: y }),
      })),
      types: types.map((t) => {
        const on = v.exam_type_id === t.id;
        const disabled = usedTypes.has(t.id) && !on;
        return {
          t,
          on,
          disabled,
          note: disabled
            ? `Already added in ${v.exam_year}`
            : t.is_year_end
              ? 'Year-end exam: decides pass/fail and promotion'
              : '',
          press: () => (disabled ? undefined : set({ exam_type_id: t.id })),
        };
      }),
      typesLoading: typesQ.isPending,
      noTypes: !typesQ.isPending && types.length === 0,
      typeErr: err.type,
      classes: schoolClasses.map((c) => {
        const on = v.levels.includes(c);
        return {
          cls: c,
          label: short(c),
          on,
          press: () =>
            set({
              levels: on ? v.levels.filter((x) => x !== c) : [...v.levels, c].sort((a, b) => a - b),
            }),
        };
      }),
      allLabel: allOn ? 'Clear' : 'All classes',
      toggleAll: () => set({ levels: allOn ? [] : [...schoolClasses] }),
      clsErr: err.levels,
      clash: err.clash,
      dates: [
        field('start_date', 'First day', true),
        field('end_date', 'Last day', true),
        field('result_date', 'Result date', true, 'The day results are due out'),
        field(
          'return_date',
          'Marksheets back',
          false,
          'Optional. When signed marksheets come back',
        ),
      ],
      notes,
      submit,
      cancel: closeForm,
    };
  }

  /* -------------------------------------------------------------- copy */

  const copyRows = prevList.map((e) => ({
    key: e.id,
    name: e.exam_name,
    ye: e.is_year_end,
    classes: classSpan(e.levels, short),
    dates: `${dm(bumpYear(e.start_date))} – ${dmy(bumpYear(e.end_date))} · result ${dm(bumpYear(e.result_date))}`,
    on: !copyOff.has(e.id),
    press: () => {
      const next = new Set(copyOff);
      if (next.has(e.id)) next.delete(e.id);
      else next.add(e.id);
      setCopyOff(next);
    },
  }));
  const copyPicked = prevList.filter((e) => !copyOff.has(e.id) && e.exam_type_id);
  const copy: CopyV = {
    title: `Copy ${year - 1} exams to ${year}`,
    note: 'Same exams, classes and dates, one year later. You can change any date after. Routines and result PDFs are not copied.',
    rows: copyRows,
    button: copyMany.isPending
      ? 'Adding…'
      : copyPicked.length
        ? `Add ${plural(copyPicked.length, 'exam')}`
        : 'Pick an exam',
    canGo: copyPicked.length > 0 && !copyMany.isPending,
    busy: copyMany.isPending,
    go: () => {
      if (!copyPicked.length || copyMany.isPending) return;
      copyMany.mutate(
        copyPicked.map((e) => {
          const input: ExamInput = {
            exam_type_id: e.exam_type_id ?? 0,
            exam_year: year,
            levels: e.levels,
            start_date: bumpYear(e.start_date),
            end_date: bumpYear(e.end_date),
            result_date: bumpYear(e.result_date),
          };
          if (e.return_date) input.return_date = bumpYear(e.return_date);
          return input;
        }),
      );
    },
    cancel: () => setSheet(null),
  };

  const v: ExamsV = {
    year,
    years: sessionYearChoices(all, CURRENT_YEAR),
    setYear,
    sub,
    loading: examsQ.isPending,
    message,
    list: rows,
    shown,
    chips,
    clsLabel: cls === null ? 'All classes' : label(cls),
    clsRows,
    gapText,
    noMatch,
    clear,
    canCopy: prevList.length > 0 && rows.length === 0,
    prevYear: year - 1,
    openAdd,
    closeExam: () => {
      setSelId(null);
      setSheet(null);
    },
    openCopy: () => setSheet('copy'),
    sel: selRow,
    detail,
    sheet,
    setSheet,
    form: formV,
    copy,
    toast,
    today,
  };

  /* ----------------------------------------------------------- pop-ups */

  const closeDialog = () => setDialog(null);
  const name = cur ? `${cur.exam_name} ${cur.exam_year}` : '';
  const short2 = selRow?.p.short ?? [];
  const pdfFile = pdfCls !== null ? curFiles.find((f) => f.class === pdfCls) : undefined;
  const cancelBtn: PopupButton = { label: 'Cancel', onPress: closeDialog };
  const warnBox = (title: string, lines: string[]) => (
    <View className="mt-3 gap-1 rounded-[12px] border border-[#fee685] bg-[#fffbeb] px-3 py-2.5">
      <Text weight="semibold" className="text-sm text-[#7b3306]">
        {title}
      </Text>
      {lines.map((l) => (
        <Text key={l} className="text-[13px] leading-[18px] text-[#7b3306]">
          {l}
        </Text>
      ))}
    </View>
  );

  const popups = cur ? (
    <>
      <MarksDialog
        wide={wide}
        open={dialog === 'pub'}
        onClose={closeDialog}
        title={`Publish ${name} results?`}
        text={`Students, parents and the school website will see ${cur.exam_name} results for every class in it. Marksheets are made in the background.`}
        buttons={[
          {
            label: visibility.isPending ? 'Publishing…' : 'Publish results',
            primary: true,
            onPress: () => !visibility.isPending && visibility.mutate({ e: cur, visible: true }),
            testID: 'exams-publish-confirm',
          },
          ...(short2.length
            ? [{ label: 'Open marks entry', onPress: () => enterMarks(cur, short2[0]!.cls) }]
            : []),
          cancelBtn,
        ]}
        testID="exams-publish"
      >
        {short2.length
          ? warnBox(
              'Not every mark is in',
              short2.map(
                (r) =>
                  `${label(r.cls)}: ${r.left.toLocaleString('en-US')} of ${r.all.toLocaleString('en-US')} students missing marks`,
              ),
            )
          : null}
      </MarksDialog>
      <MarksDialog
        wide={wide}
        open={dialog === 'hide'}
        onClose={closeDialog}
        title={`Hide ${name} results?`}
        text={`Students, parents and the website stop seeing ${cur.exam_name} results for every class. Marks stay as they are, and you can publish again any time.`}
        buttons={[
          {
            label: 'Hide results',
            danger: true,
            solid: true,
            onPress: () => !visibility.isPending && visibility.mutate({ e: cur, visible: false }),
            testID: 'exams-hide-confirm',
          },
          cancelBtn,
        ]}
        testID="exams-hide"
      />
      <MarksDialog
        wide={wide}
        open={dialog === 'del'}
        onClose={closeDialog}
        title={`Delete ${name}?`}
        text={
          selRow && selRow.p.marks > 0
            ? `This also deletes the ${selRow.p.marks.toLocaleString('en-US')} marks entered for it, its marksheets, routine and result PDFs. This can’t be undone.`
            : 'No marks are entered for it yet. The routine and result PDFs go too.'
        }
        buttons={[
          {
            label: remove.isPending ? 'Deleting…' : 'Delete exam',
            danger: true,
            solid: true,
            onPress: () => !remove.isPending && remove.mutate(cur),
            testID: 'exams-delete-confirm',
          },
          cancelBtn,
        ]}
        testID="exams-delete"
      >
        {cur.visible ? warnBox('Students and parents can see these results now', []) : null}
      </MarksDialog>
      <MarksDialog
        wide={wide}
        open={dialog === 'rmroutine'}
        onClose={closeDialog}
        title="Remove the routine?"
        text={`${fileName(cur.routine) || 'The routine'} is removed from ${name} and from the website.`}
        buttons={[
          {
            label: 'Remove routine',
            danger: true,
            solid: true,
            onPress: () => !routineDelete.isPending && routineDelete.mutate(cur.id),
            testID: 'exams-routine-remove-confirm',
          },
          cancelBtn,
        ]}
      />
      <MarksDialog
        wide={wide}
        open={dialog === 'rmpdf'}
        onClose={closeDialog}
        title="Delete the result PDF?"
        text={`${pdfFile?.file_name ?? 'The PDF'} is deleted for ${pdfCls !== null ? label(pdfCls) : 'this class'}. Students of that class see their own results again once ${cur.exam_name} is published.`}
        buttons={[
          {
            label: 'Delete PDF',
            danger: true,
            solid: true,
            onPress: () =>
              pdfCls !== null &&
              !resultDelete.isPending &&
              resultDelete.mutate({ id: cur.id, cls: pdfCls }),
            testID: 'exams-pdf-remove-confirm',
          },
          cancelBtn,
        ]}
      />
    </>
  ) : null;

  return (
    <View className="flex-1 bg-white">
      {wide ? <WideExams v={v} /> : <PhoneExams v={v} />}
      {popups}
    </View>
  );
}
