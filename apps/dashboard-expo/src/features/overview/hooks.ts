/** TanStack Query hooks for the admin overview. Keys live under the tenant's private namespace. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AttendanceRange, DashboardHome, DashboardOverview } from '@/lib/api';
import { sessionUserId, useApi, useSession } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';

/**
 * The whole admin home from one request (GET /api/dashboard). The overview part is also written
 * under its own key: that is the only piece the on-device cache keeps (query-persist/policy.ts),
 * and it paints the home straight away on a cold start while the request runs. The SMS balance and
 * fee summary are written under the keys of the SMS and Fees pages, so opening them is instant.
 */
export function useDashboard(days: AttendanceRange, today: string) {
  const { dashboard } = useApi();
  const queryClient = useQueryClient();
  const { resolution } = useTenant();
  const session = useSession();
  const tenant = resolution.tenantKey;
  const key = (...parts: unknown[]) =>
    privateQueryKey(tenant, 'dashboard', sessionUserId(session) ?? 'anon', ...parts);
  return useQuery({
    queryKey: key('home', days, today),
    queryFn: async ({ signal }) => {
      const home = await dashboard.get(days, today, signal);
      queryClient.setQueryData(key('overview'), home.overview);
      if (home.sms) queryClient.setQueryData(privateQueryKey(tenant, 'sms-balance'), home.sms);
      if (home.fees) {
        queryClient.setQueryData(privateQueryKey(tenant, 'fee-summary', today), home.fees);
      }
      return home;
    },
    // Switching the chart range keeps the old page on screen; a cold start shows the saved
    // overview (the other parts fill in when the request returns).
    placeholderData: (previous): DashboardHome | undefined => {
      if (previous) return previous;
      const overview = queryClient.getQueryData<DashboardOverview>(key('overview'));
      return overview
        ? { overview, attendance: [], attention: null, fees: null, sms: null }
        : undefined;
    },
  });
}

/** The subscription: one request shared with the subscription gate and the Billing page (same key). */
export function useBillingSummary() {
  const { billing } = useApi();
  const { resolution } = useTenant();
  return useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'billing'),
    queryFn: ({ signal }) => billing.current(signal),
    staleTime: 5 * 60_000,
  });
}

/** Automatic text settings, for the "Turn on attendance SMS" setup step. */
export function useSmsSettings(enabled: boolean) {
  const { sms } = useApi();
  const { resolution } = useTenant();
  return useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-settings'),
    queryFn: ({ signal }) => sms.settings(signal),
    enabled,
    staleTime: 60_000,
  });
}
