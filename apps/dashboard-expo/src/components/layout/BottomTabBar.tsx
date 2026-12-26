/**
 * Phone navigation (Expo-only pattern). The most-used destinations of each role are tabs, kept
 * within thumb reach; the full role menu lives in the drawer behind the navbar menu button
 * (MobileDrawer, like the web dashboard's burger). On a route that is not a tab, no tab is active.
 *
 * Design: a docked surface (bg-sidebar, hairline border-t, soft upward shadow), not a floating
 * bar. At 390px a floating bar costs side insets and a bottom gap and hovers over table rows; the
 * dashboard's navbar and sidebar are docked flat surfaces too. One soft pill (primary/10) slides
 * behind the active icon (ui/Slide: Reanimated on native, a CSS transition on web; instant
 * when the OS asks for reduced motion); the
 * active icon and label switch to primary/foreground with a bolder label, inactive tabs are muted.
 * Tabs are full-height (64px) touch targets with tab semantics and pressed feedback.
 */
import { usePathname } from 'expo-router';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { linkProps } from '@/navigation/linkProps';
import { useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useNav } from '@/navigation/nav-context';
import { useNavbarSlot } from '@/navigation/navbar-slot';
import { isActive } from '@/navigation/nav-items';
import { badgeLabel, useTabBadge } from '@/navigation/tab-badges';
import { cn } from '@/lib/utils';
import { layout } from '@/theme/tokens';
import { Slide } from '@/components/ui/Slide';
import { PILL, pillX } from './tab-indicator-geometry';

/** Soft lift above content; RN boxShadow string (NativeWind v4 cannot express it, see README). */
const BAR_SHADOW = '0 -1px 3px 0 rgba(15, 23, 42, 0.04), 0 -4px 12px -2px rgba(15, 23, 42, 0.06)';

function Tab({
  id,
  label,
  icon,
  active,
  href,
  onPress,
  testID,
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  href: string;
  onPress: () => void;
  testID: string;
}) {
  const badge = useTabBadge(id);
  const amber = !!useNav().platform;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      aria-selected={active}
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      {...linkProps(href, onPress)}
      testID={testID}
      className="flex-1 items-center gap-1 pt-2 active:scale-95 active:opacity-70"
      style={{ minHeight: layout.bottomBarHeight }}
    >
      <View className="h-8 w-14 items-center justify-center">
        <Icon icon={icon} size={20} color={active ? 'foreground' : 'mutedForeground'} />
        {badge ? (
          <View
            testID={`${testID}-badge`}
            className={cn(
              'border-sidebar absolute -top-0.5 left-8 h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 px-1',
              amber ? 'bg-amber-600' : 'bg-destructive',
            )}
          >
            <Text
              size="xs"
              weight="bold"
              color="primaryForeground"
              className="text-[10px] leading-3"
            >
              {badgeLabel(badge)}
            </Text>
          </View>
        ) : null}
      </View>
      <Text
        size="xs"
        weight={active ? 'semibold' : 'medium'}
        color={active ? 'foreground' : 'mutedForeground'}
        numberOfLines={1}
        className="text-[11px] leading-4"
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function BottomTabBar() {
  const pathname = usePathname();
  const navigate = useGuardedNavigate();
  const insets = useSafeAreaInsets();
  const [barWidth, setBarWidth] = useState(0);
  const { tabs, homeHref, platform } = useNav();
  // -1 when the route is not a tab (the page was opened from the drawer). The super admin has a
  // More tab in place of the drawer, which holds every other page.
  const found = tabs.findIndex((t) => isActive(pathname, t.href, t.href === homeHref));
  const activeIndex = found < 0 && platform ? tabs.length - 1 : found;
  // A page docks its own bar here for now (Marks entry's save bar).
  const { hideTabs } = useNavbarSlot();
  if (hideTabs) return null;

  return (
    <View
      role="tablist"
      testID="bottom-tab-bar"
      className="border-border bg-sidebar flex-row border-t px-1"
      style={{ paddingBottom: insets.bottom, boxShadow: BAR_SHADOW }}
      onLayout={(e: LayoutChangeEvent) => setBarWidth(e.nativeEvent.layout.width - 8)}
    >
      {barWidth > 0 && activeIndex >= 0 ? (
        <View pointerEvents="none" className="absolute inset-y-0 left-1 right-1">
          <Slide
            testID="tab-indicator"
            x={pillX(activeIndex, tabs.length, barWidth)}
            {...PILL}
            className="bg-primary/10 rounded-full"
          />
        </View>
      ) : null}
      {tabs.map((tab, i) => (
        <Tab
          key={tab.id}
          id={tab.id}
          label={tab.label}
          icon={tab.icon}
          active={i === activeIndex}
          href={tab.href}
          onPress={() => navigate(tab.href)}
          testID={`tab-${tab.id}`}
        />
      ))}
    </View>
  );
}
