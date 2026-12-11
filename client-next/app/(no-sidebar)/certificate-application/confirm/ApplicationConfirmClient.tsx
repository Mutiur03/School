'use client';

import { useState } from 'react';
import Link from 'next/link';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import ConfirmDownloadPDF from '@/components/ConfirmDownloadPDF';
import type { SchoolConfig } from '@/types';
import type { ApplicationRecord } from '@/queries/certificate-application.queries';
import {
  APPLICANT_ID_TYPE_LABELS,
  APPLICANT_RELATION_LABELS,
  APPLICATION_DOCUMENT_LABELS,
  districts,
  upazilas,
} from '@school/shared-schemas';

const API = '/api/certificate-applications';

function Row({ label, value }: { label: string; value?: string | number | null }) {
  if (value == null || value === '') return null;
  return (
    <div className="grid gap-1 border-b border-slate-100 py-2.5 sm:grid-cols-[12rem_1fr] sm:gap-4">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="text-sm font-medium text-slate-900">{value}</dd>
    </div>
  );
}

export default function ApplicationConfirmClient({
  application,
  schoolConfig,
}: {
  application: ApplicationRecord;
  schoolConfig: SchoolConfig;
}) {
  const { id, data } = application;
  const [confirming, setConfirming] = useState(false);
  const [isConfirmed, setIsConfirmed] = useState(application.status === 'approved');

  async function confirm() {
    setConfirming(true);
    try {
      await axios.patch(`${API}/${id}/status`, { status: 'approved' });
      toast.success('Application confirmed');
      setIsConfirmed(true);
    } catch {
      toast.error('Failed to confirm application');
    } finally {
      setConfirming(false);
    }
  }

  if (isConfirmed) {
    return (
      <ConfirmDownloadPDF
        title1="Application Confirmed!"
        title2="Download Your Application"
        bannerText="Print it, sign it and submit it at the school with the attachments listed on it."
        schoolConfig={schoolConfig}
        pdfUrl={`${API}/${id}/pdf`}
        downloadFilename={`Application_${data.exam}_${data.passing_year}_${data.roll}.pdf`}
      />
    );
  }

  return (
    <div className="min-h-screen w-full bg-slate-100 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="rounded-t-xl bg-slate-800 p-6 text-white sm:p-8">
          <h1 className="text-2xl font-bold sm:text-3xl">Review application</h1>
          <p className="mt-2 text-sm text-slate-300">
            Check every detail carefully. Once confirmed, you cannot modify this application.
          </p>
        </div>

        <dl className="space-y-0 bg-white p-5 sm:p-8">
          <Row
            label="Documents"
            value={data.documents.map((d) => APPLICATION_DOCUMENT_LABELS[d].bn).join(', ')}
          />
          <Row label="Exam" value={data.exam} />
          <Row label="Passing year" value={data.passing_year} />
          <Row label="Roll" value={data.roll} />
          <Row label="Registration no." value={data.registration_no} />
          <Row label="Student" value={data.student_name_bn} />
          <Row label="Father" value={data.father_name_bn} />
          <Row label="Mother" value={data.mother_name_bn} />
          <Row label="Gender" value={data.gender} />
          <Row label="Applicant" value={APPLICANT_RELATION_LABELS[data.applicant_relation].bn} />
          {'applicant_name_bn' in data && (
            <Row label="Applicant's name" value={data.applicant_name_bn} />
          )}
          <Row label="Village/Road" value={data.address_village_road_bn} />
          <Row label="Post office" value={data.address_post_office_bn} />
          <Row
            label="Upazila/Thana"
            value={upazilas.find((u) => u.id === data.address_upazila)?.bn}
          />
          <Row label="District" value={districts.find((d) => d.id === data.address_district)?.bn} />
          <Row label="Mobile" value={data.mobile} />
          <Row
            label={`${APPLICANT_ID_TYPE_LABELS[data.applicant_id_type].en} no.`}
            value={data.applicant_id_no}
          />
        </dl>

        <div className="rounded-b-xl border-t border-slate-200 bg-white p-6">
          <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4">
            <p className="font-medium text-amber-900">Check every detail before you confirm</p>
            <p className="mt-1 text-xs text-amber-800">
              The application PDF can be downloaded only after you confirm. Once confirmed, edits
              are locked until an admin unlocks the form.
            </p>
          </div>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            {/* `!` beats the global unlayered `a:hover` colour/opacity rule. */}
            <Link
              href={`/certificate-application?id=${id}`}
              className="text-slate-800! hover:opacity-100! inline-flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-6 text-sm font-medium transition hover:bg-slate-50"
            >
              Edit details
            </Link>
            <button
              type="button"
              onClick={confirm}
              disabled={confirming}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-blue-600 px-6 text-sm font-medium text-white transition hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 active:scale-[0.98] disabled:opacity-60"
            >
              {confirming && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm application
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
