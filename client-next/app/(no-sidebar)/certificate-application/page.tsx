import { Suspense } from 'react';
import { fetchSchoolConfig } from '@/queries/school.queries';
import ApplicationClient from './ApplicationClient';

export const metadata = {
  title: 'Application for Academic Transcript / Certificate',
};

export default async function CertificateApplicationPage() {
  const { academic } = await fetchSchoolConfig();
  // Boys'/girls' schools imply gender; co-ed (or unset) asks for it.
  const schoolGender =
    academic.gender === 'Boys' || academic.gender === 'Girls' ? academic.gender : null;
  return (
    <Suspense fallback={null}>
      <ApplicationClient schoolGender={schoolGender} />
    </Suspense>
  );
}
