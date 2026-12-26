import { Redirect } from 'expo-router';
import { useEffect } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { PLATFORM_NAV } from '@/features/platform/nav';
import { PLATFORM_LINKS } from '@/features/platform/routes';
import { usePlatformNeeds } from '@/features/platform/ui';
import { NavProvider } from '@/navigation/nav-context';
import { PageSlot } from '@/navigation/PageSlot';
import { RoleGate } from '@/navigation/RoleGate';
import { setTabBadge } from '@/navigation/tab-badges';
import { useTenant } from '@/tenant/TenantProvider';
import { View } from 'react-native';

/**
 * Platform (super-admin) app: its own shell and menu (sidebar on wide screens, bottom tabs on
 * phones). Only rendered in platform mode with a super_admin session; a school session that
 * opens /platform by URL is sent back to its own home (no platform client exists for it). The
 * server enforces super_admin + super-admin host on every call regardless.
 */
export default function PlatformLayout() {
  const { resolution } = useTenant();
  if (resolution.source !== 'platform') return <Redirect href="/" />;
  return (
    <RoleGate role="super_admin">
      <NavProvider value={PLATFORM_NAV}>
        <Badges />
        <AppShell>
          <View className="flex-1 bg-slate-50">
            <PageSlot />
          </View>
        </AppShell>
      </NavProvider>
    </RoleGate>
  );
}

/** Menu counts: schools that need you on Overview, waiting requests on SMS. */
function Badges() {
  const { needIds, waiting } = usePlatformNeeds();
  const schools = needIds.size;
  const requests = waiting.length;
  useEffect(() => {
    setTabBadge(PLATFORM_LINKS.overview.id, schools);
    setTabBadge(PLATFORM_LINKS.sms.id, requests);
  }, [schools, requests]);
  return null;
}
