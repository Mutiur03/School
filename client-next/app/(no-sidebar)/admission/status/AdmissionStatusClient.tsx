'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Loader2, SearchX } from 'lucide-react';
import {
  admissionLookupSchema,
  filterNumericInput,
  type AdmissionLookupData,
} from '@school/shared-schemas';

const inputClass =
  'w-full rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-blue-500 focus-visible:ring-1 focus-visible:ring-blue-500';

export default function AdmissionStatusClient() {
  const router = useRouter();
  const [notFound, setNotFound] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AdmissionLookupData>({
    resolver: zodResolver(admissionLookupSchema),
    defaultValues: { admission_user_id: '', phone: '' },
  });

  async function onSubmit(body: AdmissionLookupData) {
    setNotFound(false);
    try {
      const { data } = await axios.post('/api/admission-forms/lookup', body);
      router.push(`/admission/form/confirm/${data.data.id}`);
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        setNotFound(true);
        return;
      }
      toast.error(
        (axios.isAxiosError(error) && error.response?.data?.message) ||
          'Could not check admission status',
      );
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="mb-2 text-3xl font-bold text-gray-800">Admission Status</h1>
      <p className="mb-8 text-gray-600">
        Enter your User ID and mobile number to find your admission form. A form that is not
        confirmed yet can be edited while admission is open.
      </p>
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-5 rounded-lg border border-gray-200 bg-white p-6 shadow-sm"
        noValidate
      >
        <div>
          <label
            htmlFor="admission_user_id"
            className="mb-1 block text-sm font-medium text-gray-700"
          >
            User ID
          </label>
          <input
            id="admission_user_id"
            type="text"
            maxLength={50}
            spellCheck={false}
            autoComplete="off"
            {...register('admission_user_id')}
            className={inputClass}
          />
          {errors.admission_user_id && (
            <p className="mt-1 text-xs text-red-600">{errors.admission_user_id.message}</p>
          )}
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
            autoComplete="tel"
            placeholder="e.g. 01712345678"
            {...register('phone', {
              setValueAs: (v) => filterNumericInput(String(v ?? '')).slice(0, 11),
            })}
            className={inputClass}
          />
          {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>}
          <p className="mt-1 text-xs text-gray-500">
            Use the father&apos;s, mother&apos;s, or guardian&apos;s phone number given in the
            admission form.
          </p>
        </div>

        {notFound && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800"
          >
            <SearchX className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>No admission form found for the given details.</span>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 font-medium text-white hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:opacity-60"
        >
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSubmitting ? 'Checking…' : 'Check Status'}
        </button>
      </form>
    </div>
  );
}
