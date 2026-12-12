/**
 * Port of dashboard/src/components/Navbar.tsx: sticky `h-[3.5rem] bg-sidebar border-b px-3 sm:px-5`,
 * role title on the left ("Admin", `text-lg sm:text-xl font-semibold`), Power button on the right
 * (`bg-popover rounded-full p-2`, scaled 0.8).
 *
 * Expo differences (deliberate):
 *  - the active school is shown next to the role title (tenant branding requirement); the web
 *    navbar has no school identity because each school has its own dashboard deployment;
 *  - phones (`compact`): menu button that opens the drawer (MobileDrawer), then the current
 *    page's title with the school name under it, and an account avatar on the right in place of
 *    the Power button. The role is shown in the drawer header instead.
 */
import { Link, usePathname } from 'expo-router';
import { Image, Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Menu } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { useNav } from '@/navigation/nav-context';
import { titleForPath } from '@/navigation/nav-items';
import { useTenant } from '@/tenant/TenantProvider';
import { UserMenu } from './UserMenu';

function SchoolIdentity() {
  const { branding } = useTenant();
  return (
    <View
      className="min-w-0 shrink flex-row items-center gap-2"
      accessibilityLabel={`Active school: ${branding.displayName}`}
      testID="school-identity"
    >
      <View className="bg-border h-5 w-px" />
      {branding.logoUrl ? (
        <Image
          source={{ uri: branding.logoUrl }}
          accessibilityIgnoresInvertColors
          className="h-6 w-6 rounded"
        />
      ) : null}
      <Text size="sm" weight="medium" color="mutedForeground" numberOfLines={1} className="shrink">
        {branding.displayName}
      </Text>
    </View>
  );
}

function CompactNavbar({ menuOpen, onOpenMenu }: { menuOpen: boolean; onOpenMenu: () => void }) {
  const { title, entries, homeHref } = useNav();
  const { branding } = useTenant();
  const pathname = usePathname();
  const pageTitle = titleForPath(pathname, entries, homeHref) ?? title;
  return (
    <View
      testID="navbar"
      className="border-border bg-sidebar z-[3] h-14 flex-row items-center gap-1 border-b pl-1.5 pr-2"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open menu"
        accessibilityState={{ expanded: menuOpen }}
        testID="navbar-menu"
        onPress={onOpenMenu}
        className="active:bg-sidebar-accent h-11 w-11 items-center justify-center rounded-lg"
      >
        <Icon icon={Menu} size={22} />
      </Pressable>
      <View
        className="min-w-0 flex-1 pl-0.5"
        accessibilityLabel={`${pageTitle}, ${branding.displayName}`}
        testID="navbar-title"
      >
        <Text weight="semibold" numberOfLines={1} className="text-[17px] leading-[22px]">
          {pageTitle}
        </Text>
        <Text size="xs" color="mutedForeground" numberOfLines={1} testID="school-identity">
          {branding.displayName}
        </Text>
      </View>
      <UserMenu placement="sheet" trigger="avatar" />
    </View>
  );
}

export function Navbar({
  compact,
  menuOpen = false,
  onOpenMenu,
}: {
  compact: boolean;
  menuOpen?: boolean;
  onOpenMenu?: () => void;
}) {
  const { title, homeHref } = useNav();
  const navigate = useGuardedNavigate();
  if (compact) return <CompactNavbar menuOpen={menuOpen} onOpenMenu={onOpenMenu ?? (() => {})} />;
  return (
    <View
      testID="navbar"
      className="border-border bg-sidebar z-[3] h-14 flex-row items-center justify-between gap-2 border-b px-3 sm:px-5"
    >
      <View className="min-w-0 shrink flex-row items-center gap-3">
        <Link
          href={homeHref}
          accessibilityRole="link"
          testID="navbar-home"
          onPress={(e) => {
            e.preventDefault();
            navigate(homeHref);
          }}
        >
          <Text weight="semibold" numberOfLines={1} className="text-lg sm:text-xl">
            {title}
          </Text>
        </Link>
        <SchoolIdentity />
      </View>
      <UserMenu placement="dropdown" />
      {/* Web's sidebar starts 1px up and covers this border, so the sidebar runs into the
          navbar seamlessly; RN web can't stack the sidebar over the navbar, so mask it here. */}
      <View pointerEvents="none" className="bg-sidebar absolute -bottom-px left-0 h-px w-[249px]" />
    </View>
  );
}
