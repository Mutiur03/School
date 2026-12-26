/** Phone bar of a page that is one step in (NavbarSlot `heading`): back arrow, title and a sub line. */
function StepNavbar({
  back,
  heading,
}: {
  back: NavbarBack;
  heading: { title: string; sub?: string };
}) {
  return (
    <View
      testID="navbar"
      className="border-border bg-sidebar z-[3] h-14 flex-row items-center gap-1 border-b pl-1.5 pr-4"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={back.label}
        testID="navbar-back"
        onPress={back.onPress}
        className="active:bg-sidebar-accent h-11 w-11 items-center justify-center rounded-lg"
      >
        <Icon icon={ChevronLeft} size={22} />
      </Pressable>
      <View className="min-w-0 flex-1 pl-0.5" testID="navbar-title">
        <Text
          weight="semibold"
          accessibilityRole="header"
          numberOfLines={1}
          className="text-[17px] leading-[22px]"
        >
          {heading.title}
        </Text>
        {heading.sub ? (
          <Text size="xs" color="mutedForeground" numberOfLines={1}>
            {heading.sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Navbar. The web dashboard's (dashboard/src/components/Navbar.tsx) shows the role title and a
 * Power button; the Expo app shows the current page instead, and the school lives in the drawer,
 * sidebar and rail headers (tenant branding requirement).
 *
 *  - phones (`compact`, < 768px): menu button that opens the drawer (MobileDrawer), the current
 *    page's title with the school name under it, a ⋯ button when the page puts one in the slot, and an account avatar.
 *  - tablets and laptops: 64px bar beside the sidebar or rail (its border lines up with their
 *    headers): the menu section / dropdown above the page title, and the account button, with
 *    the user's name from 1024px.
 */
import { usePathname } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ChevronLeft, Ellipsis, Menu, Plus } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useNav } from '@/navigation/nav-context';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { useNavbarSlot, type NavbarBack } from '@/navigation/navbar-slot';
import {
  crumbForPath,
  isActive,
  offMenuTitle,
  titleForPath,
  type NavHref,
} from '@/navigation/nav-items';
import { cn } from '@/lib/utils';
import { useTenant } from '@/tenant/TenantProvider';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { UserMenu } from './UserMenu';

/**
 * Super admin phone bar: the page's title once with a line under it, a back arrow on pages that
 * are not tabs, and on the right the page's own button (New school, ⋯) or the account.
 */
function PlatformNavbar({ moreHref }: { moreHref: NavHref }) {
  const { title, entries, homeHref, tabs } = useNav();
  const pathname = usePathname();
  const navigate = useGuardedNavigate();
  const slot = useNavbarSlot();
  const isTab = tabs.some((t) => isActive(pathname, t.href, t.href === homeHref));
  const back =
    slot.back ?? (isTab ? undefined : { label: 'Back', onPress: () => navigate(moreHref) });
  const pageTitle =
    slot.title ?? titleForPath(pathname, entries, homeHref) ?? offMenuTitle(pathname) ?? title;
  return (
    <View
      testID="navbar"
      className={cn(
        'border-border bg-sidebar z-[3] h-[60px] flex-row items-center gap-1 border-b pr-2.5',
        back ? 'pl-1.5' : 'pl-4',
      )}
    >
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={back.label}
          testID="navbar-back"
          onPress={back.onPress}
          className="active:bg-sidebar-accent h-11 w-11 items-center justify-center rounded-lg"
        >
          <Icon icon={ChevronLeft} size={22} />
        </Pressable>
      ) : null}
      <View className="min-w-0 flex-1" testID="navbar-title">
        <Text
          weight="semibold"
          accessibilityRole="header"
          numberOfLines={1}
          className="text-[19px] leading-6"
        >
          {pageTitle}
        </Text>
        {slot.sub ? (
          <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
            {slot.sub}
          </Text>
        ) : null}
      </View>
      {slot.more ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={slot.more.label}
          testID={slot.more.testID ?? 'navbar-more'}
          onPress={slot.more.onPress}
          className="active:bg-sidebar-accent h-11 w-11 items-center justify-center rounded-lg"
        >
          <Icon icon={slot.more.icon ?? Ellipsis} size={20} />
        </Pressable>
      ) : null}
      {slot.action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={slot.action.label}
          testID={slot.action.testID}
          onPress={slot.action.onPress}
          className="bg-primary h-11 w-11 items-center justify-center rounded-[10px] active:opacity-80"
        >
          <Icon icon={slot.action.icon ?? Plus} size={20} color="primaryForeground" />
        </Pressable>
      ) : slot.more ? null : (
        <UserMenu placement="sheet" trigger="avatar" />
      )}
    </View>
  );
}

function CompactNavbar({ menuOpen, onOpenMenu }: { menuOpen: boolean; onOpenMenu: () => void }) {
  const { title, entries, homeHref } = useNav();
  const { branding } = useTenant();
  const pathname = usePathname();
  const pageTitle = titleForPath(pathname, entries, homeHref) ?? offMenuTitle(pathname) ?? title;
  const { more, back, heading } = useNavbarSlot();
  if (back && heading) return <StepNavbar back={back} heading={heading} />;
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
      {more ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={more.label}
          testID={more.testID ?? 'navbar-more'}
          onPress={more.onPress}
          className="active:bg-sidebar-accent h-11 w-11 items-center justify-center rounded-lg"
        >
          <Icon icon={more.icon ?? Ellipsis} size={more.icon ? 20 : 22} />
        </Pressable>
      ) : null}
      <NotificationBell />
      <UserMenu placement="sheet" trigger="avatar" />
    </View>
  );
}

/**
 * Tablet and laptop navbar, over the page column only (the sidebar or rail runs full height
 * beside it): where the page sits in the menu, the page title, and the account button.
 */
function WideNavbar({ showName }: { showName: boolean }) {
  const { title, entries, homeHref, platform } = useNav();
  const pathname = usePathname();
  const { back, action, note, title: own, crumb: path } = useNavbarSlot();
  const pageTitle =
    own ?? titleForPath(pathname, entries, homeHref) ?? offMenuTitle(pathname) ?? title;
  // The super admin menu is short: only a page inside another one says where it is.
  const crumb = platform ? null : crumbForPath(pathname, entries, homeHref);
  return (
    <View
      testID="navbar"
      className="border-border bg-sidebar z-[3] h-16 flex-row items-center gap-3 border-b pl-6 pr-4"
    >
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={back.label}
          testID="navbar-back"
          onPress={back.onPress}
          className="hover:bg-accent active:bg-accent -ml-3 h-11 w-11 items-center justify-center rounded-lg"
        >
          <Icon icon={ChevronLeft} size={22} />
        </Pressable>
      ) : null}
      <View
        className="min-w-0 flex-1"
        accessibilityLabel={crumb ? `${pageTitle}, ${crumb}` : pageTitle}
        testID="navbar-title"
      >
        {path ? (
          <View className="flex-row gap-1">
            <Pressable accessibilityRole="link" onPress={path.onPress} testID="navbar-crumb">
              <Text className="text-[13px] leading-[18px] text-slate-500 hover:underline">
                {path.parent}
              </Text>
            </Pressable>
            <Text numberOfLines={1} className="shrink text-[13px] leading-[18px] text-slate-500">
              {`/ ${path.name}`}
            </Text>
          </View>
        ) : crumb ? (
          <Text size="xs" color="mutedForeground" numberOfLines={1}>
            {crumb}
          </Text>
        ) : null}
        <Text
          weight="semibold"
          numberOfLines={1}
          accessibilityRole="header"
          className="text-[19px] leading-6"
        >
          {pageTitle}
        </Text>
      </View>
      {note ? (
        <Text
          color="mutedForeground"
          numberOfLines={1}
          className="text-[14px]"
          testID="navbar-note"
        >
          {note}
        </Text>
      ) : null}
      {action ? (
        <Button
          label={action.label}
          icon={action.icon}
          onPress={action.onPress}
          testID={action.testID}
        />
      ) : null}
      <NotificationBell />
      <UserMenu placement="dropdown" trigger={showName ? 'pill' : 'avatar'} />
    </View>
  );
}

export function Navbar({
  compact,
  menuOpen = false,
  onOpenMenu,
  showName = true,
}: {
  compact: boolean;
  menuOpen?: boolean;
  onOpenMenu?: () => void;
  /** Wide navbar only: the user's name beside the avatar (>= 1024px). */
  showName?: boolean;
}) {
  const { platform } = useNav();
  if (compact && platform) return <PlatformNavbar moreHref={platform.moreHref} />;
  if (compact) return <CompactNavbar menuOpen={menuOpen} onOpenMenu={onOpenMenu ?? (() => {})} />;
  return <WideNavbar showName={showName} />;
}
