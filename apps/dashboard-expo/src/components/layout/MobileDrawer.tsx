/**
 * Navigation drawer: phones (< 768px) open it from the navbar menu button, portrait tablets
 * (768-1023px) from the icon rail. Replaces the old "More"
 * bottom sheet: the full role menu (same SidebarNav, labels, sections and dropdowns as the desktop
 * sidebar) slides in from the left, 85% of the screen at most 308px wide, over a dimmed page.
 *
 *   header  school logo (or initials tile), school name, role badge, close button
 *   search  admin only (NavConfig.search): ~45 links, so typing beats scrolling; filled field,
 *           40px on phones, 42px on tablets
 *   menu    SidebarNav with 44px rows; picking a link closes the drawer
 *   footer  account row (name, role) opening the same account sheet as the navbar avatar
 *
 * Tap outside, the close button or Android back closes it; AppShell also closes it whenever the
 * route changes (a link here, or Signed-in devices / Profile from the account sheet).
 */
import { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Icon } from '@/components/ui/Icon';
import { XIcon } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { useNav } from '@/navigation/nav-context';
import { navSearchSize } from './nav-metrics';
import { NavSearchField } from './NavSearchField';
import { SchoolHeader } from './SchoolHeader';
import { SidebarNav } from './Sidebar';
import { UserMenu } from './UserMenu';

const DRAWER_MAX_WIDTH = 308;
/** Edge shadow towards the page (RN boxShadow string, see BottomTabBar). */
const DRAWER_SHADOW = '8px 0 24px -8px rgba(2, 6, 23, 0.25)';

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close menu"
      testID="drawer-close"
      onPress={onClose}
      className="active:bg-sidebar-accent h-11 w-11 items-center justify-center rounded-lg"
    >
      <Icon icon={XIcon} size={20} color="mutedForeground" />
    </Pressable>
  );
}

export function MobileDrawer({
  open,
  onClose,
  openGroupId,
  accountPlacement = 'sheet',
}: {
  open: boolean;
  onClose: () => void;
  /** Dropdown to show open (a dropdown's icon was tapped in the rail); default: the current page's. */
  openGroupId?: string | null;
  /** Phones: bottom sheet. Portrait tablets (rail layout): menu above the account row. */
  accountPlacement?: 'sheet' | 'dropup';
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { search } = useNav();
  const [query, setQuery] = useState('');

  // Start every opening with the full menu.
  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  return (
    <AnimatedModal visible={open} variant="drawer" scrimOpacity={0.45} onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close menu" className="absolute inset-0" onPress={onClose} />
      <View
        role="navigation"
        accessibilityLabel="Main navigation"
        testID="mobile-drawer"
        className="border-border bg-sidebar absolute bottom-0 left-0 top-0 border-r"
        style={{
          width: Math.min(DRAWER_MAX_WIDTH, Math.round(width * 0.85)),
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          boxShadow: DRAWER_SHADOW,
        }}
      >
        <SchoolHeader action={<CloseButton onClose={onClose} />} />
        {search ? (
          <View className="px-3 pb-1 pt-3">
            <NavSearchField
              value={query}
              onChangeText={setQuery}
              size={navSearchSize(true, accountPlacement === 'sheet')}
              testID="drawer-search"
            />
          </View>
        ) : null}
        <ScrollView
          className="flex-1"
          contentContainerClassName="pb-3 pt-1.5"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <SidebarNav touch query={query} onNavigate={onClose} openGroupId={openGroupId} />
        </ScrollView>
        <View className="border-border border-t px-2 pb-3 pt-2">
          <UserMenu placement={accountPlacement} trigger="row" />
        </View>
      </View>
    </AnimatedModal>
  );
}
