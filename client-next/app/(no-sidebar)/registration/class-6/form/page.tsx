import { redirect } from 'next/navigation';
import { fetchSchoolConfig } from '@/queries/school.queries';
import { getClass6RegistrationSettings } from '@/queries/registration.queries';
import RegistrationFormClient from '../../_shared/RegistrationFormClient';

export const metadata = {
  title: 'Class Six Registration Form',
};

export default async function Class6RegistrationFormPage() {
  const [settings, schoolConfig] = await Promise.all([
    getClass6RegistrationSettings(),
    fetchSchoolConfig(),
  ]);

  if (!settings.reg_open) {
    redirect('/');
  }

  return <RegistrationFormClient kind="class-6" schoolConfig={schoolConfig} settings={settings} />;
}
