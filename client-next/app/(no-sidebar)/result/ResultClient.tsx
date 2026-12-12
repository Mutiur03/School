'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Download, Eye, LogOut, Loader2, AlertTriangle } from 'lucide-react';
import {
  downloadBlob,
  openBlobInNewTab,
  getFilenameFromContentDisposition,
} from '@school/common-ui/blob';
import {
  classLabel,
  className,
  filterNumericInput,
  sectionsOf,
  type SchoolClass,
  publicResultVerifySchema,
  type PublicResultVerifyData,
  type PublicResultVerifyInput,
} from '@school/shared-schemas';
import type { PublicExamOption } from '@/queries/public-result.queries';
import { getFileUrl } from '@/lib/cdn';

type ExamOption = PublicExamOption;
interface SessionOption {
  year: number;
  exams: ExamOption[];
}
interface VerifyResponse {
  token: string;
  student: { id: number; name: string };
  sessions: SessionOption[];
}
interface ResultRow {
  subject: string;
  marks: number;
  full_mark: number | null;
}
/** `result-pdf` = the PDF the school uploaded; undefined = generated marksheet. */
type PdfSource = 'result-pdf' | undefined;

interface ExamResult {
  /** The school also uploaded a result PDF for this class. */
  hasResultPdf?: boolean;
  resultPdfKey?: string;
  student: {
    name: string;
    roll: number;
    class: number;
    section: string;
    year: number;
  };
  exam_name: string;
  result_date: string | null;
  rows: ResultRow[];
  total: number;
  total_full: number;
}

const ROLL_OPTIONS = Array.from({ length: 70 }, (_, i) => i + 1);
const currentYear = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 6 }, (_, i) => currentYear - i);

function errMsg(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    return (error.response?.data as { message?: string })?.message ?? fallback;
  }
  return fallback;
}

type ResultClientProps = {
  initialYear: number;
  initialClass: number;
  initialExams: ExamOption[];
  classes: SchoolClass[];
};

export default function ResultClient({
  initialYear,
  initialClass,
  initialExams,
  classes,
}: ResultClientProps) {
  const defaultValues: PublicResultVerifyInput = {
    year: String(initialYear),
    class: String(initialClass),
    section: sectionsOf(initialClass, classes)[0],
    roll: String(ROLL_OPTIONS[0]),
    phone: '',
  };
  const {
    register,
    handleSubmit,
    control,
    reset,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<PublicResultVerifyInput, unknown, PublicResultVerifyData>({
    resolver: zodResolver(publicResultVerifySchema),
    defaultValues,
    mode: 'onSubmit',
  });

  const watchedYear = useWatch({ control, name: 'year' });
  const watchedClass = useWatch({ control, name: 'class' });
  // [''] = the class has no sections: the dropdown is hidden and section is sent as ''.
  const sections = useMemo(
    () => sectionsOf(Number(watchedClass), classes),
    [watchedClass, classes],
  );

  // Keep the section valid for the selected class.
  useEffect(() => {
    if (!sections.includes(String(getValues('section')))) setValue('section', sections[0]);
  }, [sections, getValues, setValue]);

  const [formExams, setFormExams] = useState<ExamOption[]>(initialExams);
  const [formExam, setFormExam] = useState(initialExams[0]?.exam_name ?? '');
  const [loadingExams, setLoadingExams] = useState(false);
  const skipInitialExamFetch = useRef(true);

  const [verified, setVerified] = useState<PublicResultVerifyData | null>(null);
  const [session, setSession] = useState<VerifyResponse | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedExam, setSelectedExam] = useState<string>('');

  const [result, setResult] = useState<ExamResult | null>(null);
  // School uploaded a result PDF for this exam+class: show only View/Download, no marks table.
  // Blob URL of the uploaded result PDF, shown inline (set only when no individual result is shown).
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const pdfOnly = pdfUrl !== null;
  function showPdf(next: string | null) {
    setPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return next;
    });
  }
  const [loadingResult, setLoadingResult] = useState(false);
  const [unpublished, setUnpublished] = useState(false);
  // Which button is running ('view' | 'download' + optional '-result-pdf'); only that one spins.
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const examsForYear = useMemo<ExamOption[]>(() => {
    if (!session || selectedYear == null) return [];
    return session.sessions.find((s) => s.year === selectedYear)?.exams ?? [];
  }, [session, selectedYear]);

  const selectedExamMeta = useMemo(
    () => examsForYear.find((e) => e.exam_name === selectedExam) ?? null,
    [examsForYear, selectedExam],
  );

  const authHeader = session ? { Authorization: `Bearer ${session.token}` } : undefined;

  useEffect(() => {
    const yearNum = Number(watchedYear);
    const classNum = Number(watchedClass);
    if (!yearNum || !classNum) {
      setFormExams([]);
      setFormExam('');
      return;
    }

    // First paint already has the server-fetched list for the default year/class.
    if (skipInitialExamFetch.current && yearNum === initialYear && classNum === initialClass) {
      skipInitialExamFetch.current = false;
      return;
    }
    skipInitialExamFetch.current = false;

    let cancelled = false;
    setLoadingExams(true);
    axios
      .get('/api/public-results/exams', {
        params: { year: yearNum, class: classNum },
      })
      .then(({ data }) => {
        if (cancelled) return;
        const exams = (data.data as ExamOption[]) ?? [];
        setFormExams(exams);
        setFormExam(exams[0]?.exam_name ?? '');
      })
      .catch(() => {
        if (cancelled) return;
        setFormExams([]);
        setFormExam('');
      })
      .finally(() => {
        if (!cancelled) setLoadingExams(false);
      });

    return () => {
      cancelled = true;
    };
  }, [watchedYear, watchedClass, initialYear, initialClass]);

  async function onVerify(body: PublicResultVerifyData) {
    if (!formExam) {
      toast.error('Select an exam');
      return;
    }
    try {
      const { data } = await axios.post('/api/public-results/verification', body);
      const payload = data.data as VerifyResponse;
      setVerified(body);
      setSession(payload);
      const yearNum = body.year;
      const exams = payload.sessions.find((s) => s.year === yearNum)?.exams ?? [];
      const preferredMeta =
        exams.find((e) => e.exam_name === formExam) ??
        formExams.find((e) => e.exam_name === formExam) ??
        exams[0] ??
        null;
      const preferred = preferredMeta?.exam_name ?? formExam;
      setSelectedYear(yearNum);
      setSelectedExam(preferred);
      setResult(null);

      // Always ask the server: an unpublished exam may still have an uploaded result PDF.
      await fetchResult(payload.token, yearNum, preferred);
    } catch (error) {
      toast.error(errMsg(error, 'Could not verify student details'));
    }
  }

  async function fetchResult(token: string, yearNum: number, exam: string) {
    setLoadingResult(true);
    setUnpublished(false);
    try {
      const { data } = await axios.get('/api/public-results', {
        params: { year: yearNum, exam },
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = data.data as ExamResult & { pdfOnly?: boolean };
      if (body.pdfOnly) {
        showPdf(getFileUrl(body.resultPdfKey) || null);
        setResult(null);
      } else {
        showPdf(null);
        setResult(body);
      }
    } catch (error) {
      setResult(null);
      showPdf(null);
      if (axios.isAxiosError(error) && error.response?.status === 403) {
        setUnpublished(true);
        return;
      }
      toast.error(errMsg(error, 'Could not load result'));
    } finally {
      setLoadingResult(false);
    }
  }

  function handleSelect(yearNum: number, exam: string) {
    setSelectedYear(yearNum);
    setSelectedExam(exam);
    if (!session) return;

    fetchResult(session.token, yearNum, exam);
  }

  async function getPdf(source?: PdfSource): Promise<{ blob: Blob; filename: string } | null> {
    if (!session || selectedYear == null || !selectedExam) return null;
    const res = await axios.get('/api/public-results/marksheet', {
      params: { year: selectedYear, exam: selectedExam, source },
      headers: authHeader,
      responseType: 'blob',
    });
    const filename =
      getFilenameFromContentDisposition(res.headers['content-disposition']) ??
      `marksheet_${selectedExam}_${selectedYear}.pdf`;
    return { blob: res.data as Blob, filename };
  }

  async function handleView(source?: PdfSource) {
    setBusyKey(source ? `view-${source}` : 'view');
    try {
      if (source === 'result-pdf' && result?.resultPdfKey) {
        window.open(getFileUrl(result.resultPdfKey), '_blank', 'noopener,noreferrer');
        return;
      }
      const pdf = await getPdf(source);
      if (pdf) openBlobInNewTab(pdf.blob);
    } catch (error) {
      toast.error(errMsg(error, 'Could not open marksheet'));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDownload(source?: PdfSource) {
    setBusyKey(source ? `download-${source}` : 'download');
    try {
      const pdf = await getPdf(source);
      if (pdf) downloadBlob(pdf.blob, pdf.filename);
    } catch (error) {
      toast.error(errMsg(error, 'Could not download marksheet'));
    } finally {
      setBusyKey(null);
    }
  }

  function handleLogout() {
    setSession(null);
    setVerified(null);
    setSelectedYear(null);
    setSelectedExam('');
    setResult(null);
    showPdf(null);
    setUnpublished(false);
    reset(defaultValues);
  }

  // ---- Lookup screen ----
  if (!session) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <h1 className="mb-2 text-3xl font-bold text-gray-800">Check Result</h1>
        <p className="mb-8 text-gray-600">
          Enter session, class, section, roll, and a registered mobile number to view your result
          and download your academic transcript (marksheet).
        </p>
        <form
          onSubmit={handleSubmit(onVerify)}
          className="space-y-5 rounded-lg border border-gray-200 bg-white p-6 shadow-sm"
          noValidate
        >
          <div>
            <label htmlFor="year" className="mb-1 block text-sm font-medium text-gray-700">
              Session
            </label>
            <select
              id="year"
              {...register('year')}
              className="w-full rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            >
              {YEAR_OPTIONS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            {errors.year && <p className="mt-1 text-xs text-red-600">{errors.year.message}</p>}
          </div>
          <div className="space-y-4">
            <div className="min-w-0">
              <label htmlFor="klass" className="mb-1 block text-sm font-medium text-gray-700">
                Class
              </label>
              <select
                id="klass"
                {...register('class')}
                className="w-full rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              >
                {classes.map(({ class: c }) => (
                  <option key={c} value={c}>
                    {className(c)}
                  </option>
                ))}
              </select>
              {errors.class && <p className="mt-1 text-xs text-red-600">{errors.class.message}</p>}
            </div>
            {sections[0] !== '' && (
              <div className="min-w-0">
                <label htmlFor="section" className="mb-1 block text-sm font-medium text-gray-700">
                  Section
                </label>
                <select
                  id="section"
                  {...register('section')}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                >
                  {sections.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {errors.section && (
                  <p className="mt-1 text-xs text-red-600">{errors.section.message}</p>
                )}
              </div>
            )}
            <div className="min-w-0">
              <label htmlFor="roll" className="mb-1 block text-sm font-medium text-gray-700">
                Roll
              </label>
              <select
                id="roll"
                {...register('roll')}
                className="w-full rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              >
                {ROLL_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              {errors.roll && <p className="mt-1 text-xs text-red-600">{errors.roll.message}</p>}
            </div>
          </div>
          <div>
            <label htmlFor="exam" className="mb-1 block text-sm font-medium text-gray-700">
              Examination
            </label>
            <select
              id="exam"
              value={formExam}
              onChange={(e) => setFormExam(e.target.value)}
              disabled={loadingExams || formExams.length === 0}
              className="w-full rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:bg-gray-50 disabled:text-gray-500"
            >
              {loadingExams ? (
                <option value="">Loading exams…</option>
              ) : formExams.length === 0 ? (
                <option value="">No exam found</option>
              ) : (
                formExams.map((ex) => (
                  <option key={ex.exam_name} value={ex.exam_name}>
                    {ex.exam_name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label htmlFor="phone" className="mb-1 block text-sm font-medium text-gray-700">
              Mobile Number
            </label>
            <input
              id="phone"
              type="tel"
              inputMode="numeric"
              maxLength={11}
              spellCheck={false}
              {...register('phone', {
                setValueAs: (v) => filterNumericInput(String(v ?? '')).slice(0, 11),
              })}
              className="w-full rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-blue-500 focus-visible:ring-1 focus-visible:ring-blue-500"
              placeholder="e.g. 01712345678…"
              autoComplete="tel"
            />
            {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>}
            <p className="mt-1 text-xs text-gray-500">
              Use the father&apos;s or mother&apos;s phone number on record.
            </p>
          </div>
          <button
            type="submit"
            disabled={isSubmitting || !formExam || loadingExams}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 font-medium text-white hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isSubmitting ? 'Verifying…' : 'View Result'}
          </button>
        </form>
      </div>
    );
  }

  // ---- Result screen ----
  const btn =
    'inline-flex items-center justify-center gap-2 rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60';
  const primaryBtn =
    'inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60';
  const busy = busyKey !== null;
  const icon = (key: string, Idle: typeof Eye) =>
    busyKey === key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Idle className="h-4 w-4" />;
  const actionButtons = (
    <div className="flex flex-wrap justify-center gap-3 border-t border-gray-100 px-5 py-4">
      <button onClick={() => handleView()} disabled={busy} className={btn}>
        {icon('view', Eye)}
        View Marksheet
      </button>
      <button onClick={() => handleDownload()} disabled={busy} className={primaryBtn}>
        {icon('download', Download)}
        Download Marksheet
      </button>
      {result?.hasResultPdf && (
        <button onClick={() => handleView('result-pdf')} disabled={busy} className={btn}>
          {icon('view-result-pdf', Eye)}
          View Result PDF
        </button>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">{session.student.name}</h1>
          {verified && (
            <p className="text-sm text-gray-500">
              {classLabel(Number(verified.class))}
              {verified.section && ` ${verified.section}`} · Roll {verified.roll} · Session{' '}
              {verified.year}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" /> Exit
        </button>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {session.sessions.length > 1 && (
          <div>
            <label htmlFor="result-year" className="mb-1 block text-sm font-medium text-gray-700">
              Year
            </label>
            <select
              id="result-year"
              value={selectedYear ?? ''}
              onChange={(e) => {
                const yearNum = Number(e.target.value);
                const firstExam =
                  session.sessions.find((s) => s.year === yearNum)?.exams[0]?.exam_name ?? '';
                handleSelect(yearNum, firstExam);
              }}
              className="w-full rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-blue-500 focus-visible:ring-1 focus-visible:ring-blue-500"
            >
              {session.sessions.map((s) => (
                <option key={s.year} value={s.year}>
                  {s.year}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className={session.sessions.length > 1 ? '' : 'sm:col-span-2'}>
          <label htmlFor="result-exam" className="mb-1 block text-sm font-medium text-gray-700">
            Examination
          </label>
          <select
            id="result-exam"
            value={selectedExam}
            onChange={(e) => selectedYear != null && handleSelect(selectedYear, e.target.value)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-blue-500 focus-visible:ring-1 focus-visible:ring-blue-500"
          >
            {examsForYear.map((ex) => (
              <option key={ex.exam_name} value={ex.exam_name}>
                {ex.exam_name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        {loadingResult ? (
          <div className="flex items-center justify-center gap-2 py-16 text-gray-500">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading result…
          </div>
        ) : unpublished || (selectedExamMeta?.visible === false && !result && !pdfOnly) ? (
          <div
            role="status"
            aria-live="polite"
            className="relative overflow-hidden px-6 py-16 text-center sm:py-20"
          >
            <div className="relative mx-auto flex max-w-md flex-col items-center">
              <div className="mb-7 flex h-24 w-24 items-center justify-center rounded-2xl border border-amber-200/80 bg-amber-50 shadow-[0_12px_40px_-16px_rgba(180,83,9,0.35),inset_0_1px_0_rgba(255,255,255,0.9)]">
                <AlertTriangle
                  className="result-seal-float h-12 w-12 text-amber-600"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </div>

              <h2 className="text-balance text-2xl font-bold tracking-tight text-[#1b3a5c] sm:text-[1.65rem]">
                Not Published Yet
              </h2>
              <p className="mt-3 text-pretty text-lg leading-relaxed text-slate-600">
                Check back after the school releases the results.
              </p>
            </div>
          </div>
        ) : pdfOnly ? (
          <iframe src={pdfUrl ?? undefined} title="Result PDF" className="h-[80vh] w-full" />
        ) : result ? (
          <>
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-gray-100 px-5 py-4 text-sm text-gray-600">
              <span>
                <span className="text-gray-400">Class:</span> {className(result.student.class)}
              </span>
              <span>
                <span className="text-gray-400">Roll:</span> {result.student.roll}
              </span>
              {result.student.section && (
                <span>
                  <span className="text-gray-400">Section:</span> {result.student.section}
                </span>
              )}
              <span>
                <span className="text-gray-400">Examination:</span> {result.exam_name}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-left text-gray-600">
                    <th className="px-5 py-2.5 font-medium">Subject</th>
                    <th className="px-5 py-2.5 text-right font-medium">Marks</th>
                    <th className="px-5 py-2.5 text-right font-medium">Full Marks</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r) => (
                    <tr key={r.subject} className="border-t border-gray-100">
                      <td className="px-5 py-2.5 text-gray-800">{r.subject}</td>
                      <td className="px-5 py-2.5 text-right text-gray-800">{r.marks}</td>
                      <td className="px-5 py-2.5 text-right text-gray-500">{r.full_mark ?? '-'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-gray-200 bg-gray-50 font-semibold">
                    <td className="px-5 py-2.5 text-gray-800">Total</td>
                    <td className="px-5 py-2.5 text-right text-gray-800">{result.total}</td>
                    <td className="px-5 py-2.5 text-right text-gray-600">{result.total_full}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {actionButtons}
          </>
        ) : (
          <div className="py-16 text-center text-gray-500">No result to display.</div>
        )}
      </div>
    </div>
  );
}
