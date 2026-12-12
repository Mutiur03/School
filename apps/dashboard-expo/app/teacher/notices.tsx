/** Teacher notices: school-wide ones plus those meant for teachers (GET /api/notices). */
import { useQuery } from '@tanstack/react-query';
import { NoticesScreen } from '@/features/notices/NoticesScreen';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';

export default function TeacherNotices() {
  const { notices } = useApi();
  const { resolution } = useTenant();
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'notices', 'teacher'),
    queryFn: ({ signal }) => notices.list(signal),
    staleTime: 60_000,
  });
  return <NoticesScreen role="teacher" query={q} />;
}
