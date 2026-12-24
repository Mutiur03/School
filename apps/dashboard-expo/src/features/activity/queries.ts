import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';

/** Keys under this school's (or the platform's) private namespace. */
export function useActivityKey() {
  const { resolution } = useTenant();
  return (...parts: readonly unknown[]) =>
    privateQueryKey(resolution.tenantKey, 'activity', ...parts);
}
