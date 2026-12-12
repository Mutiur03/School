/** The school's weekly off days as a query, plus the pure helpers in weekly-off-model.ts. */
import { useQuery } from '@tanstack/react-query';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { DEFAULT_WEEKLY_OFF_DAYS, WEEKLY_OFF_KEY } from './weekly-off-model';

export * from './weekly-off-model';

/** The school's off days, Friday and Saturday until the first answer (and on errors). */
export function useWeeklyOffDays() {
  const { school } = useApi();
  const { resolution } = useTenant();
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, ...WEEKLY_OFF_KEY),
    queryFn: ({ signal }) => school.getWeeklyOffDays(signal),
    staleTime: 5 * 60_000,
  });
  return { days: q.data ?? [...DEFAULT_WEEKLY_OFF_DAYS], query: q };
}
