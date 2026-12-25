import { Suspense } from 'react';
import { Chart } from '@/components/Chart';
import { ExtraHome } from '@/components/ExtraHome';
import { NoticeBoard } from '@/components/NoticeBoard';
import { fetchSchoolConfig } from '@/queries/school.queries';
import { admissionClasses, getAdmissionData } from '@/queries/admission.queries';

export const revalidate = 60;

export default async function Home() {
  const [school, admission] = await Promise.all([fetchSchoolConfig(), getAdmissionData()]);

  return (
    <>
      {/* The header shows the name as an image; this is its text heading for search and screen readers. */}
      <h1 className="sr-only">
        {school.name.en} {school.name.bn}
      </h1>
      <NoticeBoard />
      <Chart school={school} admissionClasses={admissionClasses(admission)} />
      <Suspense fallback={null}>
        <ExtraHome />
      </Suspense>
    </>
  );
}
