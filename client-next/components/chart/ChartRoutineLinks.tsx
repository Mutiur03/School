'use client';

import type { MouseEvent } from 'react';
import { useRoutinePDF } from '@/hooks/useSchoolData';
import { getFileUrl } from '@/lib/cdn';
import { classLabel, type SchoolClass } from '@school/shared-schemas';

export function ChartRoutineLinks({ classes }: { classes: SchoolClass[] }) {
  const routineQuery = useRoutinePDF();

  const handleRoutineClick = async (e: MouseEvent) => {
    e.preventDefault();
    const pdfUrl = routineQuery.data ?? (await routineQuery.refetch()).data;
    if (pdfUrl) {
      window.open(getFileUrl(pdfUrl), '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <ul>
      {classes.map(({ class: cls }) => (
        <li key={cls}>
          <button type="button" onClick={handleRoutineClick} className="as-link">
            {classLabel(cls, 'bn')}
          </button>
        </li>
      ))}
    </ul>
  );
}
