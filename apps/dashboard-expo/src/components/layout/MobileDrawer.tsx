/**
 * Phone navigation drawer (< 768px), opened from the navbar menu button. Replaces the old "More"
 * bottom sheet: the full role menu (same SidebarNav, labels, sections and dropdowns as the desktop
 * sidebar) slides in from the left, 85% of the screen at most 308px wide, over a dimmed page.
 *
 *   header  school logo (or initials tile), school name, role badge, close button
 *   search  admin only (NavConfig.search): ~45 links, so typing beats scrolling
 *   menu    SidebarNav with 44px rows; picking a link closes the drawer
 *   footer  account row (name, role) opening the same account sheet as the navbar avatar
 *
 * Tap outside, the close button or Android back closes it; AppShell also closes it whenever the
 * route changes (a link here, or Active sessions / Profile from the account sheet).
 */
import { useEffect, useState } from 'react';
import { Image, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { XIcon } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { SearchInput } from '@/components/ui/SearchInput';
import { Text } from '@/components/ui/Text';
import { useNav } from '@/navigation/nav-context';
import { useTenant } from '@/tenant/TenantProvider';
import { SidebarNav } from './Sidebar';
import { UserMenu } from './UserMenu';

const DRAWER_MAX_WIDTH = 308;
/** Edge shadow towards the page (RN boxShadow string, see BottomTabBar). */
const DRAWER_SHADOW = '8px 0 24px -8px rgba(2, 6, 23, 0.25)';

/** "Lalbagh Pilot High School" -> "LP"; one word -> its first two letters. */
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

function DrawerHeader({ onClose }: { onClose: () => void }) {
  const { branding } = useTenant();
  const { title } = useNav();
  return (
    <View className="border-border flex-row items-center gap-3 border-b py-3 pl-4 pr-2">
      {branding.logoUrl ? (
        <Image
          source={{ uri: branding.logoUrl }}
          accessibilityIgnoresInvertColors
          className="h-10 w-10 rounded-lg"
        />
      ) : (
        <View className="bg-primary h-10 w-10 items-center justify-center rounded-lg">
          <Text weight="bold" color="primaryForeground" size="sm">
            {initialsFor(branding.shortName ?? branding.displayName)}
          </Text>
        </View>
      )}
      <View className="min-w-0 flex-1 items-start gap-1">
        <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-5">
          {branding.displayName}
        </Text>
        <Badge label={title} variant="secondary" />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close menu"
        testID="drawer-close"
        onPress={onClose}
        className="active:bg-sidebar-accent h-11 w-11 items-center justify-center rounded-lg"
      >
        <Icon icon={XIcon} size={20} color="mutedForeground" />
      </Pressable>
    </View>
  );
}

export function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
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
        <DrawerHeader onClose={onClose} />
        {search ? (
          <View className="px-3 pb-1 pt-3">
            <SearchInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search menu"
              label="Search menu"
              testID="drawer-search"
            />
          </View>
        ) : null}
        <ScrollView
          className="flex-1"
          contentContainerClassName="py-2"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <SidebarNav touch query={query} onNavigate={onClose} />
        </ScrollView>
        <View className="border-border border-t p-2">
          <UserMenu placement="sheet" trigger="row" />
        </View>
      </View>
    </AnimatedModal>
  );
}
