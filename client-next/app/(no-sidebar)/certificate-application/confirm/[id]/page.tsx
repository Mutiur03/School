import { redirect } from 'next/navigation';
import { fetchSchoolConfig } from '@/queries/school.queries';
import { getApplicationRecord } from '@/queries/certificate-application.queries';
import ApplicationConfirmClient from '../ApplicationConfirmClient';

export const metadata = {
  title: 'Application Confirmation',
};

export default async function CertificateApplicationConfirmPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [schoolConfig, application] = await Promise.all([
    fetchSchoolConfig(),
    getApplicationRecord(id),
  ]);
  if (!application?.data) redirect('/certificate-application');
  return <ApplicationConfirmClient application={application} schoolConfig={schoolConfig} />;
}
