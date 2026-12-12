import ResultClient from './ResultClient';
import { fetchPublicExams } from '@/queries/public-result.queries';
import { fetchSchoolConfig } from '@/queries/school.queries';

export const metadata = {
  title: 'Check Result',
  description: 'Check your result and download your marksheet.',
};

export default async function ResultPage() {
  const year = new Date().getFullYear();
  const { classes } = await fetchSchoolConfig();
  const initialClass = classes[0]?.class ?? 6;
  const initialExams = await fetchPublicExams(year, initialClass);

  return (
    <ResultClient
      initialYear={year}
      initialClass={initialClass}
      initialExams={initialExams}
      classes={classes}
    />
  );
}
