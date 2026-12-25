/**
 * 72px icon rail: portrait tablets (768-1023px) always, and the wide layout (>= 1024px) when the
 * sidebar is collapsed. Same menu as the sidebar, top-level entries only, with a divider between
 * sections.
 *
 *   top     school tile, then the expand button (opens the drawer on tablets, the sidebar wider)
 *   links   tap to go; the current page is filled with the primary colour
 *   groups  tap to expand the menu with that dropdown open; a dot marks the one holding the page
 *   footer  34px account avatar in a 48px button, menu opens above it
 * Buttons are 48px wide, 44px tall on touch and 38px with a mouse (nav-metrics.ts).
 */
import { usePathname } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { PanelLeft } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { linkProps } from '@/navigation/linkProps';
import { useNav } from '@/navigation/nav-context';
import { isActive, railItems, type NavEntry } from '@/navigation/nav-items';
import { useTabBadge } from '@/navigation/tab-badges';
import { cn } from '@/lib/utils';
import { useTheme } from '@/theme/ThemeProvider';
import { navMetrics } from './nav-metrics';
import { SchoolTile } from './SchoolHeader';
import { UserMenu } from './UserMenu';

function RailButton({
  entry,
  active,
  holdsActive,
  touch,
  onPress,
}: {
  entry: NavEntry;
  active: boolean;
  holdsActive: boolean;
  touch: boolean;
  onPress: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const group = !!entry.items;
  const count = useTabBadge(entry.badge ?? '');
  return (
    <Pressable
      accessibilityRole={group ? 'button' : 'link'}
      accessibilityLabel={count ? `${entry.label}, ${count} new` : entry.label}
      accessibilityState={group ? { expanded: false } : { selected: active }}
      testID={`rail-${entry.id}`}
      {...(entry.items ? { onPress } : linkProps(entry.href, onPress))}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      className={cn(
        'web:transition-colors web:duration-150 w-12 items-center justify-center rounded-[10px]',
        active ? 'bg-primary' : (hovered || holdsActive) && 'bg-sidebar-accent',
      )}
      style={{ height: navMetrics(touch).railButton }}
    >
      <Icon
        icon={entry.icon}
        size={20}
        color={
          active ? 'primaryForeground' : hovered ? 'sidebarAccentForeground' : 'sidebarForeground'
        }
      />
      {count ? (
        <View
          testID={`rail-${entry.id}-badge`}
          className="bg-destructive border-sidebar absolute right-[7px] top-1.5 h-[13px] w-[13px] rounded-full border-2"
        />
      ) : null}
      {holdsActive ? (
        <View
          testID={`rail-${entry.id}-current`}
          accessibilityLabel="Current page is in this group"
          className="bg-primary absolute right-[9px] top-2 h-1.5 w-1.5 rounded-full"
        />
      ) : null}
    </Pressable>
  );
}

export function NavRail({
  touch,
  expandLabel,
  onExpand,
}: {
  touch: boolean;
  expandLabel: string;
  /** Show the full menu, with this dropdown open (null: the current page's). */
  onExpand: (groupId: string | null) => void;
}) {
  const { shadows } = useTheme();
  const pathname = usePathname();
  const navigate = useGuardedNavigate();
  const { entries, homeHref } = useNav();
  return (
    <View
      role="navigation"
      accessibilityLabel="Main navigation"
      testID="nav-rail"
      className="border-border bg-sidebar z-[2] w-[72px] items-center border-r"
      style={{ boxShadow: shadows.sidebar }}
    >
      <View className="border-border h-16 w-full items-center justify-center border-b">
        <SchoolTile />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={expandLabel}
        accessibilityState={{ expanded: false }}
        testID="rail-expand"
        onPress={() => onExpand(null)}
        className="hover:bg-sidebar-accent active:bg-sidebar-accent h-11 w-12 items-center justify-center rounded-[10px]"
      >
        <Icon icon={PanelLeft} size={20} color="mutedForeground" />
      </Pressable>
      <View className="bg-border my-1.5 h-px w-8" />
      <ScrollView
        className="w-full flex-1"
        contentContainerClassName="items-center gap-1 py-1"
        showsVerticalScrollIndicator={false}
      >
        {railItems(entries).map((item) => {
          if (item.kind === 'divider') {
            return <View key={item.id} className="bg-border my-1.5 h-px w-6" />;
          }
          const { entry } = item;
          const holdsActive = !!entry.items?.some((link) => isActive(pathname, link.href));
          const active = !entry.items && isActive(pathname, entry.href, entry.href === homeHref);
          return (
            <RailButton
              key={entry.id}
              entry={entry}
              active={active}
              holdsActive={holdsActive}
              touch={touch}
              onPress={() => (entry.items ? onExpand(entry.id) : navigate(entry.href))}
            />
          );
        })}
      </ScrollView>
      <View className="border-border w-full items-center border-t pb-3.5 pt-2">
        <UserMenu placement="dropup" trigger="rail" anchorLeft={80} />
      </View>
    </View>
  );
}
