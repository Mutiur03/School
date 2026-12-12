'use client';

import { useSyllabuses } from '@/hooks/useSchoolData';
import { getFileUrl } from '@/lib/cdn';
import { classLabel, type SchoolClass } from '@school/shared-schemas';

export function ChartSyllabusLinks({ classes }: { classes: SchoolClass[] }) {
  const syllabusesQuery = useSyllabuses();

  const handleSyllabusClick = async (classNum: number) => {
    const syllabuses = syllabusesQuery.data ?? (await syllabusesQuery.refetch()).data ?? [];
    const classSyllabuses = syllabuses.filter((syllabus) => syllabus.class === classNum);
    const latest = classSyllabuses.reduce(
      (currentLatest, syllabus) => (syllabus.year > currentLatest.year ? syllabus : currentLatest),
      classSyllabuses[0],
    );

    if (latest?.pdf_url) {
      window.open(getFileUrl(latest.pdf_url), '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <ul>
      {classes.map(({ class: classNum }) => (
        <li key={classNum}>
          <button type="button" onClick={() => handleSyllabusClick(classNum)} className="as-link">
            {classLabel(classNum, 'bn')}
          </button>
        </li>
      ))}
    </ul>
  );
}
