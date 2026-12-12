/**
 * The school's classes, fetched once per tenant and shared by every screen through the
 * react-query cache. Read-only here: the super admin edits it (app/platform/classes.tsx).
 */
import { classLabel, sectionsOf, type SchoolClass } from '@school/shared-schemas';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { classSectionLabel } from './model';

export const SCHOOL_CLASSES_KEY = ['school-classes'] as const;
const EMPTY: SchoolClass[] = [];
const EMPTY_S: string[] = [];

export function useSchoolClasses() {
  const { schoolClasses } = useApi();
  const { resolution } = useTenant();
  const query = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, ...SCHOOL_CLASSES_KEY),
    queryFn: ({ signal }) => schoolClasses.list(signal),
    staleTime: 10 * 60_000,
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
