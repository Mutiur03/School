import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { NoticeBadgeSync } from '@/features/notices/NoticeBadge';
import { TEACHER_NAV, TEACHER_NOTICE_BADGE } from '@/features/teacher/nav';
import { NavProvider } from '@/navigation/nav-context';
import { PageSlot } from '@/navigation/PageSlot';
import { RoleGate } from '@/navigation/RoleGate';
import { SubscriptionGate } from '@/navigation/SubscriptionGate';
import { useApi, useSession } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';

/** Unread notices on the Notices menu row. Same query as the notices page. */
function TeacherNoticeBadge() {
  const { notices } = useApi();
  const { resolution } = useTenant();
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'notices', 'teacher'),
    queryFn: ({ signal }) => notices.list(signal),
    enabled: useSession().status === 'authenticated',
    staleTime: 60_000,
  });
  return <NoticeBadgeSync tabId={TEACHER_NOTICE_BADGE} role="teacher" list={q.data} />;
}

/**
 * Teacher app: the dashboard shell (sidebar / bottom tabs, account menu with Switch school and
 * Sign out) with the web's teacher menu. Every screen relies on the server's own teacher checks.
 */
export default function TeacherLayout() {
  return (
    <RoleGate role="teacher">
      <NavProvider value={TEACHER_NAV}>
        <SubscriptionGate role="teacher">
          <TeacherNoticeBadge />
          <AppShell>
            <PageSlot />
          </AppShell>
        </SubscriptionGate>
      </NavProvider>
    </RoleGate>
  );
}
