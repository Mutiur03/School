/**
 * Menu shared by the wide sidebar (>= 1024px) and the phone/tablet drawer (MobileDrawer), sized to
 * the nav mockup (nav-metrics.ts). `touch` picks the density:
 *   row      44px touch / 38px mouse, padding 0 12, 8px corners, 18px icon, 15/14px text,
 *            weight 600 when current and 500 otherwise; current: primary fill, white text
 *   list     padding 6 8 12, 2px between rows
 *   section  11px/16 semibold caps, 0.06em tracking, padding 14 12 4, muted
 *   group    accent fill while open, chevron rotates; a dot marks a closed dropdown holding the
 *            current page, whose label turns semibold
 *   children 42px touch / 34px mouse, 14.5/13.5px text, indented 21px plus 12px behind a line
 * `query` swaps the tree for search results in menu order: a dropdown link appears as a child
 * row with its dropdown's name under it, a top-level link as a top row with its icon.
 */
import { usePathname } from 'expo-router';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { linkProps } from '@/navigation/linkProps';
import { ChevronDown, ChevronsLeft } from '@/components/ui/icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { ScrollView } from '@/components/ui/ScrollView';
import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useNav } from '@/navigation/nav-context';
import {
  activeGroupId,
  isActive,
  searchNav,
  type NavEntry,
  type NavHref,
  type NavLink,
} from '@/navigation/nav-items';
import { badgeLabel, useTabBadge } from '@/navigation/tab-badges';
import { cn } from '@/lib/utils';
import { useTheme } from '@/theme/ThemeProvider';
import { navMetrics, navSearchSize } from './nav-metrics';
import { NavSearchField } from './NavSearchField';
import { SchoolHeader } from './SchoolHeader';
import { UpdateSidebarCard } from '@/features/app-update/indicators';
import { UserMenu } from './UserMenu';

type RowFg = 'primaryForeground' | 'sidebarAccentForeground' | 'sidebarForeground';

function NavRow({
  active,
  open,
  child,
  touch = false,
  onPress,
  href,
  testID,
  children,
}: {
  active?: boolean;
  open?: boolean;
  child?: boolean;
  touch?: boolean;
  onPress: () => void;
  href?: string;
  testID?: string;
  children: (fg: RowFg) => React.ReactNode;
}) {
  const m = navMetrics(touch);
  // Icon colours are lucide props, so hover is tracked in JS and shared by bg, text and icon.
  const [hovered, setHovered] = useState(false);
  const fg: RowFg = active
    ? 'primaryForeground'
    : hovered || open
      ? 'sidebarAccentForeground'
      : 'sidebarForeground';
  return (
    <Pressable
      accessibilityRole={open === undefined ? 'link' : 'button'}
      accessibilityState={open === undefined ? { selected: !!active } : { expanded: open }}
      {...(href ? linkProps(href, onPress) : { onPress })}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      testID={testID}
      className={cn(
        'web:transition-colors web:duration-150 rounded-[8px] px-3',
        child ? 'justify-center' : 'flex-row items-center gap-3',
        active ? 'bg-primary' : (hovered || open) && 'bg-sidebar-accent',
      )}
      style={
        child
          ? { minHeight: m.child, paddingVertical: m.childPadY }
          : { minHeight: m.row, paddingVertical: 0 }
      }
    >
      {children(fg)}
    </Pressable>
  );
}

/** Label of a top-level row or dropdown: 15px touch / 14px mouse. */
function RowLabel({
  label,
  fg,
  strong,
  touch,
}: {
  label: string;
  fg: RowFg;
  strong: boolean;
  touch: boolean;
}) {
  return (
    <Text
      weight={strong ? 'semibold' : 'medium'}
      color={fg}
      numberOfLines={1}
      className="flex-1"
      style={{ fontSize: navMetrics(touch).font, lineHeight: 20 }}
    >
      {label}
    </Text>
  );
}

/** New items on a row, e.g. unread notices. */
function RowBadge({ id, active }: { id: string; active: boolean }) {
  const count = useTabBadge(id);
  // The super admin's counts are things to do, not alarms: amber.
  const amber = !!useNav().platform;
  if (!count) return null;
  return (
    <View
      testID={`nav-badge-${id}`}
      accessibilityLabel={`${count} new`}
      className={cn(
        'h-5 min-w-[22px] items-center justify-center rounded-full px-1.5',
        active ? 'bg-card' : amber ? 'bg-amber-100' : 'bg-destructive',
      )}
    >
      <Text
        size="xs"
        weight="semibold"
        color={active ? 'foreground' : 'primaryForeground'}
        className={cn('leading-4', amber && !active && 'text-amber-800')}
      >
        {badgeLabel(count)}
      </Text>
    </View>
  );
}

/** Label of a dropdown link (and of a search hit), with an optional hint line under it. */
function ChildLabel({
  label,
  hint,
  fg,
  active,
  touch,
}: {
  label: string;
  hint?: string | null;
  fg: RowFg;
  active: boolean;
  touch: boolean;
}) {
  return (
    <>
      <Text
        weight={active ? 'semibold' : 'medium'}
        color={fg}
        numberOfLines={1}
        style={{ fontSize: navMetrics(touch).childFont, lineHeight: 20 }}
      >
        {label}
      </Text>
      {hint ? (
        <Text
          size="xs"
          numberOfLines={1}
          color={active ? fg : 'mutedForeground'}
          className={cn('leading-4', active && 'opacity-75')}
        >
          {hint}
        </Text>
      ) : null}
    </>
  );
}

/** The 21px indent and the line on its left, shared by a dropdown's links and search hits. */
function ChildIndent({ children }: { children: ReactNode }) {
  return <View className="border-border ml-[21px] gap-0.5 border-l py-px pl-3">{children}</View>;
}

function ChildLinks({
  items,
  pathname,
  go,
  touch = false,
}: {
  items: NavLink[];
  pathname: string;
  go: (href: NavHref) => void;
  touch?: boolean;
}) {
  return (
    <View className="pt-0.5">
      <ChildIndent>
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <NavRow
              key={item.id}
              child
              touch={touch}
              active={active}
              href={item.href}
              onPress={() => go(item.href)}
              testID={`nav-${item.id}`}
            >
              {(fg) => <ChildLabel label={item.label} fg={fg} active={active} touch={touch} />}
            </NavRow>
          );
        })}
      </ChildIndent>
    </View>
  );
}

/** Same timing as the web sidebar's framer-motion dropdown (0.2s height + fade, chevron rotate). */
const GROUP_DURATION_MS = 200;

/** 0 = closed, 1 = open, animated. Core Animated (no Reanimated in the web bundle). */
function useOpenProgress(open: boolean) {
  const progress = useRef(new Animated.Value(open ? 1 : 0)).current;
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) setMounted(true);
    const animation = Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: reduceMotion ? 0 : GROUP_DURATION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // height is a layout prop
    });
    animation.start(({ finished }) => {
      if (finished && !open) setMounted(false);
    });
    return () => animation.stop();
  }, [open, progress, reduceMotion]);
  return { progress, mounted };
}

/** Animates height 0 <-> content height with a fade; children unmount once fully closed. */
function Collapse({
  progress,
  mounted,
  children,
}: {
  progress: Animated.Value;
  mounted: boolean;
  children: ReactNode;
}) {
  const [contentHeight, setContentHeight] = useState(0);
  if (!mounted) return null;
  return (
    <Animated.View
      style={{
        overflow: 'hidden',
        opacity: progress,
        height: progress.interpolate({ inputRange: [0, 1], outputRange: [0, contentHeight] }),
      }}
    >
      <View
        style={{ position: 'absolute', top: 0, left: 0, right: 0 }}
        onLayout={(e) => setContentHeight(e.nativeEvent.layout.height)}
      >
        {children}
      </View>
    </Animated.View>
  );
}

function NavGroup({
  entry,
  items,
  open,
  onToggle,
  pathname,
  go,
  touch = false,
}: {
  entry: NavEntry;
  items: NavLink[];
  open: boolean;
  onToggle: () => void;
  pathname: string;
  go: (href: NavHref) => void;
  touch?: boolean;
}) {
  const holdsActive = items.some((item) => isActive(pathname, item.href));
  const { progress, mounted } = useOpenProgress(open);
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  return (
    <>
      <NavRow open={open} touch={touch} onPress={onToggle} testID={`nav-group-${entry.id}`}>
        {(fg) => (
          <>
            <Icon icon={entry.icon} size={18} color={fg} />
            <RowLabel label={entry.label} fg={fg} strong={holdsActive} touch={touch} />
            {holdsActive && !open ? (
              <View
                testID={`nav-group-${entry.id}-current`}
                accessibilityLabel="Current page is in this group"
                className="bg-primary h-1.5 w-1.5 rounded-full"
              />
            ) : null}
            <Animated.View style={{ transform: [{ rotate }] }}>
              <Icon icon={ChevronDown} size={16} color="mutedForeground" />
            </Animated.View>
          </>
        )}
      </NavRow>
      <Collapse progress={progress} mounted={mounted}>
        <ChildLinks items={items} pathname={pathname} go={go} touch={touch} />
      </Collapse>
    </>
  );
}

export function SidebarNav({
  onNavigate,
  touch = false,
  query = '',
  openGroupId,
}: {
  onNavigate?: () => void;
  touch?: boolean;
  query?: string;
  /** Dropdown to show open at first (picked from the icon rail); default: the current page's. */
  openGroupId?: string | null;
}) {
  const pathname = usePathname();
  const navigate = useGuardedNavigate();
  const { entries, homeHref } = useNav();
  const [openId, setOpenId] = useState<string | null>(
    () => openGroupId ?? activeGroupId(pathname, entries),
  );

  // Follow the route: open the group holding it, or close all on a top-level page (the web
  // sidebar closes its dropdown on top-level link clicks). Runs after a guarded navigation lands,
  // not on mount, so a dropdown picked from the rail stays open.
  const seen = useRef({ pathname, entries });
  useEffect(() => {
    if (seen.current.pathname === pathname && seen.current.entries === entries) return;
    seen.current = { pathname, entries };
    setOpenId(activeGroupId(pathname, entries));
  }, [pathname, entries]);

  const go = (href: NavHref) => {
    onNavigate?.();
    navigate(href);
  };

  if (query.trim()) {
    const hits = searchNav(entries, query);
    return (
      <View className="gap-0.5 px-2" testID="nav-search-results">
        {hits.length === 0 ? (
          <Text color="mutedForeground" className="px-3 py-6 text-center">
            Nothing in the menu matches that.
          </Text>
        ) : null}
        {hits.map((hit) => {
          const active = isActive(pathname, hit.href, hit.href === homeHref);
          return hit.group ? (
            <ChildIndent key={hit.id}>
              <NavRow
                child
                touch={touch}
                active={active}
                href={hit.href}
                onPress={() => go(hit.href)}
                testID={`nav-hit-${hit.id}`}
              >
                {(fg) => (
                  <ChildLabel
                    label={hit.label}
                    hint={hit.group}
                    fg={fg}
                    active={active}
                    touch={touch}
                  />
                )}
              </NavRow>
            </ChildIndent>
          ) : (
            <NavRow
              key={hit.id}
              touch={touch}
              active={active}
              href={hit.href}
              onPress={() => go(hit.href)}
              testID={`nav-hit-${hit.id}`}
            >
              {(fg) => (
                <>
                  <Icon icon={hit.icon} size={18} color={fg} />
                  <RowLabel label={hit.label} fg={fg} strong={active} touch={touch} />
                </>
              )}
            </NavRow>
          );
        })}
      </View>
    );
  }

  return (
    <View className="gap-0.5 px-2">
      {entries.map((entry: NavEntry, i) => {
        const prev = entries[i - 1];
        const showSection = entry.section && entry.section !== prev?.section;
        const open = openId === entry.id;
        const active = !entry.items && isActive(pathname, entry.href, entry.href === homeHref);
        return (
          <View key={entry.id}>
            {showSection ? <SectionLabel label={entry.section!} /> : null}
            {entry.items ? (
              <NavGroup
                entry={entry}
                items={entry.items}
                open={open}
                onToggle={() => setOpenId(open ? null : entry.id)}
                pathname={pathname}
                go={go}
                touch={touch}
              />
            ) : (
              <NavRow
                touch={touch}
                active={active}
                href={entry.href}
                onPress={() => go(entry.href)}
                testID={`nav-${entry.id}`}
              >
                {(fg) => (
                  <>
                    <Icon icon={entry.icon} size={18} color={fg} />
                    <RowLabel label={entry.label} fg={fg} strong={active} touch={touch} />
                    {entry.badge ? <RowBadge id={entry.badge} active={active} /> : null}
                  </>
                )}
              </NavRow>
            )}
          </View>
        );
      })}
    </View>
  );
}

function SectionLabel({ label }: { label: string }) {
  return (
    <Text
      weight="semibold"
      color="mutedForeground"
      className="px-3 pb-1 pt-3.5 uppercase"
      style={{ fontSize: 11, lineHeight: 16, letterSpacing: 0.66 }}
    >
      {label}
    </Text>
  );
}

/**
 * Wide sidebar (>= 1024px): full height beside the navbar. School header with a collapse button
 * (to the icon rail), menu search when the role has one, the menu, and the account row.
 */
export function Sidebar({
  touch,
  onCollapse,
  openGroupId,
}: {
  touch: boolean;
  onCollapse: () => void;
  openGroupId?: string | null;
}) {
  const { shadows } = useTheme();
  const { search } = useNav();
  const [query, setQuery] = useState('');
  return (
    <View
      role="navigation"
      accessibilityLabel="Main navigation"
      testID="sidebar"
      className="border-border bg-sidebar z-[2] w-[250px] border-r"
      style={{ boxShadow: shadows.sidebar }}
    >
      <SchoolHeader
        action={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Collapse menu"
            testID="sidebar-collapse"
            onPress={onCollapse}
            className="hover:bg-sidebar-accent active:bg-sidebar-accent h-10 w-10 items-center justify-center rounded-[10px]"
          >
            <Icon icon={ChevronsLeft} size={18} color="mutedForeground" />
          </Pressable>
        }
      />
      {search ? (
        <View className="px-3 pb-1 pt-3">
          <NavSearchField
            value={query}
            onChangeText={setQuery}
            size={navSearchSize(touch, false)}
            testID="sidebar-search"
          />
        </View>
      ) : null}
      <ScrollView
        className="flex-1"
        contentContainerClassName="pb-3 pt-1.5"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <SidebarNav touch={touch} query={query} openGroupId={openGroupId} />
      </ScrollView>
      <View className="border-border border-t px-2 pb-3 pt-2">
        <UpdateSidebarCard />
        <UserMenu placement="dropup" trigger="row" anchorLeft={12} />
      </View>
    </View>
  );
}
