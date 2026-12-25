import { AppShell } from '@/components/layout/AppShell';
import { NoticeBadgeSync } from '@/features/notices/NoticeBadge';
import { useNotices } from '@/features/student/hooks';
import { STUDENT_NAV } from '@/features/student/nav';
import { NavProvider } from '@/navigation/nav-context';
import { PageSlot } from '@/navigation/PageSlot';
import { RoleGate } from '@/navigation/RoleGate';
import { SubscriptionGate } from '@/navigation/SubscriptionGate';

/** Unread notices on the Notices tab. */
function StudentNoticeBadge() {
  const q = useNotices();
  return <NoticeBadgeSync tabId="notices" role="student" list={q.data} />;
}

/** Student home: same shell as the dashboard (sidebar / bottom tabs) with the student menu. */
export default function StudentLayout() {
  return (
    <RoleGate role="student">
      <NavProvider value={STUDENT_NAV}>
        <SubscriptionGate role="student">
          <StudentNoticeBadge />
          <AppShell>
            <PageSlot />
          </AppShell>
        </SubscriptionGate>
      </NavProvider>
    </RoleGate>
  );
}
