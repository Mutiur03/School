/**
 * Admin notices: list and reading view, writer (message, PDF, who sees it, scheduling, texts to
 * guardians), edit and delete. Live data: /api/notices (see src/lib/api/notices.ts).
 */
import { useQuery } from '@tanstack/react-query';
import { NoticesScreen } from '@/features/notices/NoticesScreen';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';

export default function AdminNotices() {
  const { notices } = useApi();
  const { resolution } = useTenant();
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'notices'),
    queryFn: ({ signal }) => notices.list(signal),
    staleTime: 30_000,
  });
  return <NoticesScreen role="admin" query={q} />;
}
