import { redirect } from 'next/navigation';
import {
  getClass6RegistrationRecord,
  getClass6RegistrationSettings,
} from '@/queries/registration.queries';
import { fetchSchoolConfig } from '@/queries/school.queries';
import RegistrationFormClient from '../../../_shared/RegistrationFormClient';

interface Class6RegistrationEditPageProps {
  params: Promise<{
    id: string;
  }>;
}

export const metadata = {
  title: 'Edit Class Six Registration',
};

export default async function Class6RegistrationEditPage({
  params,
}: Class6RegistrationEditPageProps) {
  const { id } = await params;
  const [settings, record, schoolConfig] = await Promise.all([
    getClass6RegistrationSettings(),
    getClass6RegistrationRecord(id),
    fetchSchoolConfig(),
  ]);

  if (!record) {
    redirect('/registration/class-6/form');
  }

  if (record.status && record.status !== 'pending') {
    redirect(`/registration/class-6/confirm/${id}`);
  }

  if (!settings.reg_open) {
    redirect('/');
  }

  return (
    <RegistrationFormClient
      kind="class-6"
      schoolConfig={schoolConfig}
      settings={settings}
      initialRecord={record}
    />
  );
}
