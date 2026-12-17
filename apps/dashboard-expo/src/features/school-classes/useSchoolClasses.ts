/**
 * The school's classes, read from the same GET /api/school fetch as the branding (no request of
 * its own) and shared by every screen through the react-query cache. Read-only here: the super
 * admin edits it (app/platform/classes.tsx).
 */
import { classLabel, sectionsOf, type SchoolClass } from '@school/shared-schemas';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { parseSchoolClasses } from '@/lib/api/school-classes';
import { useApi } from '@/session/ApiProvider';
import { schoolInfoQuery } from '@/tenant/school-info-query';
import { useTenant } from '@/tenant/TenantProvider';
import { classSectionLabel } from './model';

const EMPTY: SchoolClass[] = [];
const EMPTY_S: string[] = [];

export function useSchoolClasses() {
  const { school } = useApi();
  const { resolution } = useTenant();
  const query = useQuery({
    ...schoolInfoQuery(resolution.tenantKey, school),
    select: (info) => parseSchoolClasses(info.classes ?? []),
    enabled: resolution.source !== 'unresolved' && resolution.source !== 'platform',
  });
  const list = query.data ?? EMPTY;
  const classes = useMemo(() => list.map((c) => c.class), [list]);
  const label = useCallback(
    (cls: number, section?: string | null) => classSectionLabel(cls, section),
    [],
  );
  return {
    query,
    /** Full rows: class, name, name_bn, sections ([] when none). */
    list,
    /** Grade numbers in school order. */
    classes,
    /** Select options for the classes, labelled "Class Six" / "KG". */
    classOptions: useMemo(
      () => classes.map((c) => ({ value: c, label: classLabel(c) })),
      [classes],
    ),
    /** Sections of a class; [''] when it has none. */
    sectionsOf: useCallback((cls: number) => sectionsOf(cls, list), [list]),
    /** Real sections of a class ([] when it has none), e.g. to hide the section picker. */
    realSections: useCallback(
      (cls: number | null | undefined) => list.find((c) => c.class === cls)?.sections ?? EMPTY_S,
      [list],
    ),
    /** "Class Six", "KG", "Class Nine A" (section omitted when '' / 'ALL') */
    label,
    /** Bangla label: "ষষ্ঠ শ্রেণি". */
    labelBn: useCallback((cls: number) => classLabel(cls, 'bn'), []),
  };
}
