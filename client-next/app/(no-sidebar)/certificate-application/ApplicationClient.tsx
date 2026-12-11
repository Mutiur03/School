'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import {
  APPLICANT_ID_TYPES,
  APPLICANT_ID_TYPE_LABELS,
  APPLICANT_RELATIONS,
  APPLICANT_RELATION_LABELS,
  APPLICATION_DOCUMENTS,
  APPLICATION_DOCUMENT_LABELS,
  APPLICATION_FIRST_YEAR,
  APPLICATION_GENDERS,
  applicantNeedsName,
  applicationExamOptions,
  certificateApplicationSchema,
  districts,
  filterBanglaInput,
  filterNumericInput,
  getUpazilasByDistrict,
  type CertificateApplicationData,
  type CertificateApplicationInput,
} from '@school/shared-schemas';
import type { ApplicationRecord } from '@/queries/certificate-application.queries';

const API = '/api/certificate-applications';
const ROUTE = '/certificate-application';
const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from(
  { length: CURRENT_YEAR - APPLICATION_FIRST_YEAR + 1 },
  (_, i) => CURRENT_YEAR - i,
);
const INPUT =
  'h-10 w-full rounded-lg border border-slate-300 bg-slate-50/60 px-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/15 aria-[invalid=true]:border-destructive';
const LABEL = 'mb-1.5 block text-[13px] font-medium text-slate-800';

type FormInput = CertificateApplicationInput;

/** Every field spelled out, so `reset()` never leaves a previous record's values behind. */
const blank = (askGender: boolean): FormInput => ({
  documents: [],
  exam: 'SSC',
  passing_year: CURRENT_YEAR,
  roll: '',
  registration_no: '',
  student_name_bn: '',
  father_name_bn: '',
  mother_name_bn: '',
  ...(askGender && { gender: 'Male' as const }),
  applicant_relation: 'father',
  applicant_name_bn: '',
  address_district: '',
  address_upazila: '',
  address_post_office_bn: '',
  address_village_road_bn: '',
  mobile: '',
  applicant_id_type: 'nid',
  applicant_id_no: '',
});

async function errMsg(error: unknown) {
  if (!axios.isAxiosError(error)) return 'Something went wrong';
  const message = (error.response?.data as { message?: unknown } | undefined)?.message;
  return Array.isArray(message)
    ? 'Please check the entered details'
    : String(message ?? 'Request failed');
}

export default function ApplicationClient({
  schoolGender,
}: {
  schoolGender: 'Boys' | 'Girls' | null;
}) {
  const askGender = !schoolGender;
  const router = useRouter();
  const editId = useSearchParams().get('id');
  // Set once saved (or opened from the confirm page): later submits edit it instead of creating another.
  const [savedId, setSavedId] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, CertificateApplicationData>({
    resolver: zodResolver(certificateApplicationSchema) as unknown as Resolver<
      FormInput,
      unknown,
      CertificateApplicationData
    >,
    defaultValues: blank(askGender),
  });

  const year = Number(useWatch({ control, name: 'passing_year' }));
  const exam = useWatch({ control, name: 'exam' });
  const examOptions = useMemo(() => applicationExamOptions(year), [year]);
  useEffect(() => {
    if (!examOptions.includes(exam)) setValue('exam', 'SSC');
  }, [examOptions, exam, setValue]);

  const relation = useWatch({ control, name: 'applicant_relation' });
  const idType = useWatch({ control, name: 'applicant_id_type' });
  const studentName = useWatch({ control, name: 'student_name_bn' });
  const district = useWatch({ control, name: 'address_district' });
  const districtUpazilas = useMemo(() => getUpazilasByDistrict(district), [district]);

  function startNew() {
    setSavedId(null);
    reset(blank(askGender));
  }

  function load({ id, status, data }: ApplicationRecord) {
    // Confirmed applications are locked: show the download page instead of the form.
    if (status === 'approved') {
      router.push(`${ROUTE}/confirm/${id}`);
      return;
    }
    setSavedId(id);
    reset({ ...blank(askGender), ...data });
  }

  // "Edit details" on the confirm page comes back here with ?id=.
  useEffect(() => {
    if (!editId) return;
    axios
      .get<{ data: ApplicationRecord }>(`${API}/${editId}`)
      .then((res) => load(res.data.data))
      .catch(async (error) => toast.error(await errMsg(error)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  async function onSubmit(body: CertificateApplicationData) {
    try {
      const saved = savedId
        ? await axios.patch<{ data: ApplicationRecord }>(`${API}/${savedId}`, body)
        : await axios.post<{ data: ApplicationRecord }>(API, body);
      setSavedId(saved.data.data.id);
      router.push(`${ROUTE}/confirm/${saved.data.data.id}`);
    } catch (error) {
      toast.error(await errMsg(error));
    }
  }

  const err = (name: keyof FormInput) =>
    errors[name] ? (
      <p id={`${name}-error`} className="text-destructive mt-1 text-xs">
        {String(errors[name]?.message)}
      </p>
    ) : null;

  const text = (
    name: keyof FormInput,
    label: string,
    filter: (v: string) => string,
    extra: React.InputHTMLAttributes<HTMLInputElement> = {},
    hint?: string,
  ) => {
    const registration = register(name, { setValueAs: (v) => filter(String(v ?? '')).trim() });
    return (
      <div>
        <label htmlFor={name} className={LABEL}>
          {label} <span className="text-destructive">*</span>
        </label>
        <input
          id={name}
          className={INPUT}
          spellCheck={false}
          aria-invalid={!!errors[name]}
          aria-describedby={
            [hint && `${name}-hint`, errors[name] && `${name}-error`].filter(Boolean).join(' ') ||
            undefined
          }
          {...extra}
          {...registration}
          onInput={(e) => {
            // setValueAs only shapes the submitted value; rewrite the field itself while typing.
            const input = e.currentTarget;
            const next = filter(input.value);
            if (next !== input.value) input.value = next;
          }}
        />
        {hint && (
          <p id={`${name}-hint`} className="text-muted-foreground mt-1 text-xs leading-4">
            {hint}
          </p>
        )}
        {err(name)}
      </div>
    );
  };
  const digits = (max: number) => (v: string) => filterNumericInput(v).slice(0, max);

  const select = (name: keyof FormInput, label: string, options: [string, string][]) => (
    <div>
      <label htmlFor={name} className={LABEL}>
        {label} <span className="text-destructive">*</span>
      </label>
      <select id={name} className={INPUT} aria-invalid={!!errors[name]} {...register(name)}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      {err(name)}
    </div>
  );

  // Titled group of fields; groups are divided by a hairline, not boxed.
  const group = (title: string, children: React.ReactNode) => (
    <div
      role="group"
      aria-label={title}
      className="grid gap-x-4 gap-y-5 border-t border-slate-200 pt-7 first:border-t-0 first:pt-0 sm:grid-cols-2"
    >
      <h2 className="text-sm font-semibold text-slate-900 sm:col-span-2">{title}</h2>
      {children}
    </div>
  );

  return (
    <div className="px-4 pb-16 pt-4 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-3xl font-semibold leading-none tracking-tighter text-slate-900 md:text-4xl">
          Application for Academic Transcript / Certificate
        </h1>
        <p className="mb-6 mt-3 text-sm leading-relaxed text-slate-600">
          Fill in Bangla exactly as in the school record. You get a Bangla application to the
          headmaster: print it, sign it and submit it at the school with the attachments listed on
          it. Each document can be applied for only once per student.
        </p>
        {savedId ? (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-blue-50 px-4 py-3 text-sm text-blue-800"
          >
            <span>
              Editing saved application{studentName ? ` of ${studentName}` : ''}. Changes are saved
              to the same record.
            </span>
            <button
              type="button"
              onClick={startNew}
              className="font-medium underline underline-offset-2 hover:text-blue-950"
            >
              Start new
            </button>
          </div>
        ) : null}

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-7 rounded-xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/5 sm:p-8"
          noValidate
        >
          {group(
            'যা প্রয়োজন (Documents)',
            <fieldset className="sm:col-span-2" aria-describedby="documents-error">
              <legend className="sr-only">Documents you are applying for</legend>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {APPLICATION_DOCUMENTS.map((d) => (
                  <label key={d} className="flex items-center gap-2 text-sm text-slate-800">
                    <input
                      type="checkbox"
                      value={d}
                      className="h-4 w-4 accent-blue-600"
                      {...register('documents')}
                    />
                    {APPLICATION_DOCUMENT_LABELS[d].bn} ({APPLICATION_DOCUMENT_LABELS[d].en})
                  </label>
                ))}
              </div>
              {err('documents')}
            </fieldset>,
          )}

          {group(
            'পরীক্ষা (Exam)',
            <>
              {select(
                'exam',
                'Exam',
                examOptions.map((o) => [o, o]),
              )}
              {select(
                'passing_year',
                'Passing year',
                YEARS.map((y) => [String(y), String(y)]),
              )}
              {text('roll', 'Roll number', digits(6), { inputMode: 'numeric' })}
              {text('registration_no', 'Registration number', digits(10), {
                inputMode: 'numeric',
              })}
            </>,
          )}

          {group(
            'শিক্ষার্থী (Student)',
            <>
              {text('student_name_bn', 'শিক্ষার্থীর নাম', filterBanglaInput)}
              {text('father_name_bn', 'পিতার নাম', filterBanglaInput)}
              {text('mother_name_bn', 'মাতার নাম', filterBanglaInput)}
              {askGender &&
                select(
                  'gender',
                  'Gender',
                  APPLICATION_GENDERS.map((g) => [g, g]),
                )}
            </>,
          )}

          {group(
            'আবেদনকারী (Applicant)',
            <>
              {select(
                'applicant_relation',
                'Who is applying?',
                APPLICANT_RELATIONS.map((r) => [
                  r,
                  `${APPLICANT_RELATION_LABELS[r].bn} (${APPLICANT_RELATION_LABELS[r].en})`,
                ]),
              )}
              {applicantNeedsName(relation) &&
                text('applicant_name_bn', 'আবেদনকারীর নাম', filterBanglaInput)}
              <div>
                <label htmlFor="address_district" className={LABEL}>
                  District <span className="text-destructive">*</span>
                </label>
                <select
                  id="address_district"
                  className={INPUT}
                  aria-invalid={!!errors.address_district}
                  {...register('address_district', {
                    onChange: () => setValue('address_upazila', ''),
                  })}
                >
                  <option value="">Select District</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.bn} ({d.name})
                    </option>
                  ))}
                </select>
                {err('address_district')}
              </div>
              <div>
                <label htmlFor="address_upazila" className={LABEL}>
                  Upazila/Thana <span className="text-destructive">*</span>
                </label>
                <select
                  id="address_upazila"
                  className={INPUT}
                  disabled={!district}
                  aria-invalid={!!errors.address_upazila}
                  {...register('address_upazila')}
                >
                  <option value="">Select Upazila/Thana</option>
                  {districtUpazilas.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.bn} ({u.name})
                    </option>
                  ))}
                </select>
                {err('address_upazila')}
              </div>
              {text('address_post_office_bn', 'ডাকঘর', filterBanglaInput)}
              {text('address_village_road_bn', 'গ্রাম/রাস্তা/বাড়ি নং', filterBanglaInput)}
              {text('mobile', 'Mobile number', digits(11), {
                inputMode: 'tel',
                autoComplete: 'tel',
              })}
              {select(
                'applicant_id_type',
                "Applicant's ID",
                APPLICANT_ID_TYPES.map((t) => [
                  t,
                  `${APPLICANT_ID_TYPE_LABELS[t].bn} (${APPLICANT_ID_TYPE_LABELS[t].en})`,
                ]),
              )}
              {text(
                'applicant_id_no',
                idType === 'birth_reg' ? 'Birth registration number' : 'NID number',
                digits(17),
                { inputMode: 'numeric' },
                idType === 'birth_reg' ? '17 digits.' : '10, 13 or 17 digits.',
              )}
            </>,
          )}

          <div className="border-t border-slate-200 pt-6">
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 active:scale-[0.98] disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSubmitting ? 'Saving…' : savedId ? 'Save changes & review' : 'Save & review'}
            </button>
            <p className="mt-3 text-center text-xs text-slate-500">
              You can preview the PDF on the next page. Once you confirm, it can no longer be
              edited.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
