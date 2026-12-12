/**
 * Dashboard frame, mirroring dashboard/src/App.tsx:
 *   >= 768: Navbar across the top, persistent 250px Sidebar below it, scrolling content
 *   <  768: Navbar (menu button, page title, account) + content + bottom tab bar; the menu button
 *           opens the role menu in a left drawer, like the web dashboard's burger
 */
import { usePathname } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { LeaveGuardProvider } from '@/navigation/LeaveGuard';
import { BottomTabBar } from './BottomTabBar';
import { MobileDrawer } from './MobileDrawer';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';

export function AppShell({ children }: { children: ReactNode }) {
  const breakpoint = useBreakpoint();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const mobile = breakpoint === 'mobile';
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Any navigation (a drawer link, a tab, Profile / Active sessions in the account sheet) or
  // growing past the phone breakpoint closes the drawer.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname, mobile]);

  return (
    <LeaveGuardProvider>
      <View
        className="bg-background flex-1"
        style={{ paddingTop: insets.top }}
        testID={mobile ? 'shell-mobile' : 'shell-desktop'}
      >
        <Navbar compact={mobile} menuOpen={drawerOpen} onOpenMenu={() => setDrawerOpen(true)} />
        {mobile ? (
          <>
            <View className="min-w-0 flex-1">{children}</View>
            <BottomTabBar />
            <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
          </>
        ) : (
          <View className="flex-1 flex-row">
            <Sidebar />
            <View className="min-w-0 flex-1">{children}</View>
          </View>
        )}
      </View>
    </LeaveGuardProvider>
  );
}
