/** TanStack Query hooks for the admin overview. Keys live under the tenant's private namespace. */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AttendanceRange } from '@/lib/api';
import { sessionUserId, useApi, useSession } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';

function useOverviewKey() {
  const { resolution } = useTenant();
  const session = useSession();
  return (...parts: unknown[]) =>
    privateQueryKey(resolution.tenantKey, 'dashboard', sessionUserId(session) ?? 'anon', ...parts);
}

export function useDashboardOverview() {
  const { dashboard } = useApi();
  const key = useOverviewKey();
  return useQuery({
    queryKey: key('overview'),
    queryFn: ({ signal }) => dashboard.overview(signal),
  });
}

export function useDashboardAttendance(days: AttendanceRange) {
  const { dashboard } = useApi();
  const key = useOverviewKey();
  return useQuery({
    queryKey: key('attendance', days),
    queryFn: ({ signal }) => dashboard.attendance(days, signal),
    placeholderData: keepPreviousData,
  });
}

/** Classes with no attendance today, today's holiday and photos waiting for review. */
export function useDashboardAttention() {
  const { dashboard } = useApi();
  const key = useOverviewKey();
  return useQuery({
    queryKey: key('attention'),
    queryFn: ({ signal }) => dashboard.attention(signal),
    staleTime: 30_000,
  });
}

// The next three share their cache with the SMS, Billing and Fee overview pages (same keys).
// useSmsSettings shares it with the SMS page's Automatic tab.

export function useSmsBalance() {
  const { sms } = useApi();
  const { resolution } = useTenant();
  return useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-balance'),
    queryFn: ({ signal }) => sms.balance(signal),
    staleTime: 60_000,
  });
}

export function useBillingSummary() {
  const { billing } = useApi();
  const { resolution } = useTenant();
  return useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'billing'),
    queryFn: ({ signal }) => billing.current(signal),
    staleTime: 5 * 60_000,
  });
}

export function useFeeSummaryToday(today: string) {
  const { fees } = useApi();
  const { resolution } = useTenant();
  return useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'fee-summary', today),
    queryFn: () => fees.summary(today),
    staleTime: 30_000,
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
