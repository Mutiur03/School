import { useMemo, type ReactNode } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { ADMIN_NAV_CONFIG, NavProvider } from '@/navigation/nav-context';
import { navForClasses } from '@/navigation/nav-items';
import { PageSlot } from '@/navigation/PageSlot';
import { RoleGate } from '@/navigation/RoleGate';
import { SubscriptionGate } from '@/navigation/SubscriptionGate';

/** Admin menu filtered by the school's classes (full menu until they load). */
function AdminNav({ children }: { children: ReactNode }) {
  const { query, classes } = useSchoolClasses();
  const value = useMemo(
    () =>
      query.data
        ? { ...ADMIN_NAV_CONFIG, entries: navForClasses(ADMIN_NAV_CONFIG.entries, classes) }
        : ADMIN_NAV_CONFIG,
    [query.data, classes],
  );
  return <NavProvider value={value}>{children}</NavProvider>;
}

/** The dashboard is the admin app; other roles are redirected to their own home. */
export default function DashboardLayout() {
  return (
    <RoleGate role="admin">
      <SubscriptionGate role="admin">
        <SubscriptionGate role="admin">
          <AdminNav>
            <AppShell>
              <PageSlot />
            </AppShell>
          </AdminNav>
        </SubscriptionGate>
      </SubscriptionGate>
    </RoleGate>
  );
}
