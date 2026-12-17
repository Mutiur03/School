/** The school's weekly off days as a query, plus the pure helpers in weekly-off-model.ts. */
import { useQuery } from '@tanstack/react-query';
import { parseWeeklyOffDays } from '@/lib/api/school';
import { useApi } from '@/session/ApiProvider';
import { schoolInfoQuery } from '@/tenant/school-info-query';
import { useTenant } from '@/tenant/TenantProvider';
import { DEFAULT_WEEKLY_OFF_DAYS } from './weekly-off-model';

export * from './weekly-off-model';

/** The school's off days, Friday and Saturday until the first answer (and on errors). */
export function useWeeklyOffDays() {
  const { school } = useApi();
  const { resolution } = useTenant();
  // Same GET /api/school fetch as the branding and the class list: no request of its own.
  const q = useQuery({
    ...schoolInfoQuery(resolution.tenantKey, school),
    select: parseWeeklyOffDays,
    enabled: resolution.source !== 'unresolved' && resolution.source !== 'platform',
  });
  return { days: q.data ?? [...DEFAULT_WEEKLY_OFF_DAYS], query: q };
}
