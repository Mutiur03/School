/**
 * Dashboard frame. Navigation by window width (hooks/nav-layout.ts):
 *   <  768     phone: navbar (menu button, page title, account) + content + bottom tab bar; the
 *              menu button opens the role menu in a left drawer, like the web dashboard's burger
 *   768-1023   rail: 72px icon rail beside navbar + content; the rail's expand button, or a
 *              dropdown's icon, opens the same drawer over the page
 *   >= 1024    sidebar: 250px sidebar beside navbar + content; it collapses to the rail, and the
 *              choice is remembered per school on this device
 * Menu rows are 44px on touch screens (tablets), smaller with a mouse.
 */
import { usePathname } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { navLayoutForWidth } from '@/hooks/nav-layout';
import { useCoarsePointer } from '@/hooks/useCoarsePointer';
import { LeaveGuardProvider } from '@/navigation/LeaveGuard';
import { NavbarSlotProvider } from '@/navigation/navbar-slot';
import { UpdateStrip } from '@/features/app-update/indicators';
import { useTenantStorage } from '@/tenant/useTenantStorage';
import { BottomTabBar } from './BottomTabBar';
import { EdgeSwipe } from './EdgeSwipe';
import { MobileDrawer } from './MobileDrawer';
import { Navbar } from './Navbar';
import { NavRail } from './NavRail';
import { SideNav } from './SideNav';
import { Sidebar } from './Sidebar';

const COLLAPSED_KEY = 'sidebar-collapsed';

/** Wide sidebar collapsed to the rail, remembered per school on this device. */
function useSidebarCollapsed(): [boolean, (collapsed: boolean) => void, boolean] {
  const storage = useTenantStorage();
  const [collapsed, setCollapsed] = useState(false);
  // The saved choice loads just after launch: only a click on the button animates.
  const [clicked, setClicked] = useState(false);
  useEffect(() => {
    let alive = true;
    void storage
      .get(COLLAPSED_KEY)
      .then((saved) => {
        if (alive && saved !== null) setCollapsed(saved === '1');
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [storage]);
  const save = (next: boolean) => {
    setClicked(true);
    setCollapsed(next);
    void storage.set(COLLAPSED_KEY, next ? '1' : '0').catch(() => {});
  };
  return [collapsed, save, clicked];
}

export function AppShell({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions();
  const layout = navLayoutForWidth(width);
  const touch = useCoarsePointer();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Dropdown to open when the menu expands from a rail icon (null: the current page's).
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [collapsed, setCollapsed, animateNav] = useSidebarCollapsed();

  // Any navigation (a drawer link, a tab, Profile / Signed-in devices in the account menu) or a
  // change of layout closes the drawer.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname, layout]);

  const openMenu = () => {
    setOpenGroup(null);
    setDrawerOpen(true);
  };
  const expandFromRail = (groupId: string | null) => {
    setOpenGroup(groupId);
    if (layout === 'rail') setDrawerOpen(true);
    else setCollapsed(false);
  };

  return (
    <LeaveGuardProvider>
      <NavbarSlotProvider>
        <EdgeSwipe
          onOpenMenu={layout === 'sidebar' ? undefined : openMenu}
          className="bg-background flex-1"
          style={{ paddingTop: insets.top }}
          testID={layout === 'phone' ? 'shell-mobile' : 'shell-desktop'}
        >
          {layout === 'phone' ? (
            <>
              <Navbar compact menuOpen={drawerOpen} onOpenMenu={openMenu} />
              <UpdateStrip />
              <View className="min-w-0 flex-1">{children}</View>
              <BottomTabBar />
            </>
          ) : (
            <SideNav
              open={layout === 'sidebar' && !collapsed}
              animate={animateNav}
              rail={
                <NavRail
                  touch={touch}
                  expandLabel={layout === 'rail' ? 'Open menu' : 'Expand menu'}
                  onExpand={expandFromRail}
                />
              }
              sidebar={
                <Sidebar
                  touch={touch}
                  openGroupId={openGroup}
                  onCollapse={() => {
                    setOpenGroup(null);
                    setCollapsed(true);
                  }}
                />
              }
            >
              <Navbar compact={false} showName={layout === 'sidebar'} />
              <View className="min-w-0 flex-1">{children}</View>
            </SideNav>
          )}
          {layout === 'sidebar' ? null : (
            <MobileDrawer
              open={drawerOpen}
              onClose={() => setDrawerOpen(false)}
              openGroupId={openGroup}
              accountPlacement={layout === 'rail' ? 'dropup' : 'sheet'}
            />
          )}
        </EdgeSwipe>
      </NavbarSlotProvider>
    </LeaveGuardProvider>
  );
}
