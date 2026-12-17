import type { SchoolApi } from '@/lib/api/school';
import { tenantQueryKey } from './query-keys';

/**
 * The one fetch of GET /api/school per school. Branding (TenantProvider) and the class list
 * (useSchoolClasses) both observe this query and pick their part with `select`, so the app
 * sends a single request for both.
 */
export const schoolInfoQuery = (tenantKey: string, school: SchoolApi) => ({
  queryKey: tenantQueryKey(tenantKey, 'school-info'),
  queryFn: ({ signal }: { signal: AbortSignal }) => school.getPublicInfo(signal),
  staleTime: 5 * 60_000,
});
