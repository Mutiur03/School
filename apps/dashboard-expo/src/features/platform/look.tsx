/**
 * Page frame and shared parts of the super admin pages (mockup "Super admin panel redesign 2").
 * The title sits once, in the top bar; a page starts with one grey line and its actions. Cards,
 * pills and logos come from kit.tsx, which the school admin's pages use too.
 */
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { usePagePad } from '@/components/layout/PageWidth';
import { Button } from '@/components/ui/Button';
import { Fab } from '@/components/ui/Fab';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { TableHead, type Col } from '@/features/finance/kit';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { NavbarSlot, type NavbarAction, type NavbarBack } from '@/navigation/navbar-slot';
import { DOT, Dot, Stat } from './kit';

export function PlatformPage({
  title,
  sub,
  lead,
  actions,
  action,
  more,
  back,
  crumb,
  children,
  ...page
}: {
  /** Page name for the scroll memory; shown only when the menu has no name for the page. */
  title: string;
  /** Set when `title` replaces the menu's name in the top bar. */
  crumb?: { parent: string; name: string; onPress: () => void };
  /** Phones: the line under the title in the bar. */
  sub?: string;
  /** Wider screens: the grey line the page starts with. */
  lead?: ReactNode;
  /** Wider screens: on the right of the lead line. `action` is added there as the main button. */
  actions?: ReactNode;
  /** The page's main button: in the lead line, or floating at the bottom right on phones. */
  action?: NavbarAction;
  /** Phones: an extra icon in the bar. */
  more?: NavbarAction;
  /** Phones: back arrow. */
  back?: NavbarBack;
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  footer?: ReactNode;
  dockFooter?: boolean;
  scrollKey?: string;
}) {
  const phone = useBreakpoint() === 'mobile';
  return (
    <View className="flex-1">
      <NavbarSlot
        title={crumb || back ? title : undefined}
        sub={phone ? sub : undefined}
        crumb={phone ? undefined : crumb}
        back={phone ? back : undefined}
        more={phone ? more : undefined}
      />
      <PageLayout title={title} hideHeader {...page}>
        {!phone && (lead || actions || action) ? (
          <View className="min-h-10 flex-row flex-wrap items-center justify-between gap-3">
            {typeof lead === 'string' ? (
              <Text tabular className="shrink text-[15px] leading-[22px] text-slate-500">
                {lead}
              </Text>
            ) : (
              (lead ?? <View />)
            )}
            <View className="flex-row flex-wrap gap-2">
              {actions}
              {action ? (
                <Button
                  testID={action.testID}
                  icon={action.icon}
                  label={action.label}
                  onPress={action.onPress}
                />
              ) : null}
            </View>
          </View>
        ) : null}
        {children}
        {/* Room under the last row, so the floating button never covers it. */}
        {phone && action ? <View className="h-14" /> : null}
      </PageLayout>
      {phone && action ? (
        <Fab label={action.label} onPress={action.onPress} testID={action.testID} />
      ) : null}
    </View>
  );
}

/** A text action in blue, flush with the edge it sits on. */
export function LinkText({
  label,
  icon,
  onPress,
  disabled,
  testID,
  accessibilityLabel,
}: {
  label: string;
  icon?: LucideIcon;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      className={cn(
        'min-h-9 flex-row items-center gap-1.5 active:opacity-60',
        disabled && 'opacity-40',
      )}
    >
      {icon ? <Icon icon={icon} size={15} rawColor="#1d4ed8" /> : null}
      <Text weight="semibold" className="text-[14px] text-blue-700 hover:underline">
        {label}
      </Text>
    </Pressable>
  );
}

export interface Tile {
  label: string;
  value: string | number;
  sub?: string;
  dot?: string;
}

/** Four number tiles: a row on laptops, two by two below. */
export function Tiles({
  tiles,
  loading,
  testID,
}: {
  tiles: readonly Tile[];
  loading?: boolean;
  testID?: string;
}) {
  const phone = useBreakpoint() === 'mobile';
  const laptop = useMinWidth('lg');
  const gap = phone ? 'gap-2.5' : 'gap-4';
  const rows = laptop ? [tiles] : [tiles.slice(0, 2), tiles.slice(2)];
  return (
    <View testID={testID} className={gap}>
      {rows.map((row, i) => (
        <View key={i} className={cn('flex-row', gap)}>
          {row.map((t) => (
            <Stat key={t.label} {...t} loading={loading} compact={phone} wrapSub />
          ))}
        </View>
      ))}
    </View>
  );
}

/** Table heading in sentence case. */
export function Head({ cols }: { cols: readonly Col[] }) {
  return (
    <TableHead
      cols={cols}
      header={(c) => (
        <Text
          key={c.label}
          weight="semibold"
          numberOfLines={1}
          className="text-[13px] leading-5 text-slate-500"
        >
          {c.label}
        </Text>
      )}
    />
  );
}

/** Chips or filters that scroll sideways to the screen edge on phones, a wrapping row elsewhere. */
export function FilterRow({ children }: { children: ReactNode }) {
  const phone = useBreakpoint() === 'mobile';
  return phone ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className="-mx-4 shrink-0 grow-0"
      contentContainerClassName="gap-2 px-4"
    >
      {children}
    </ScrollView>
  ) : (
    <View className="flex-row flex-wrap items-center gap-2">{children}</View>
  );
}

const NOTE = {
  green: { box: 'border-green-200 bg-green-50', fg: 'text-green-900', icon: '#14532d' },
  blue: { box: 'border-blue-200 bg-blue-50', fg: 'text-blue-900', icon: '#1e3a8a' },
  red: { box: 'border-red-200 bg-red-50', fg: 'text-red-900', icon: '#7f1d1d' },
} as const;

/** Coloured note on top of a page: what is true now, and what to do about it. */
export function Note({
  tone,
  icon,
  title,
  text,
  right,
  testID,
}: {
  tone: keyof typeof NOTE;
  icon: LucideIcon;
  title: string;
  text?: string | null;
  right?: ReactNode;
  testID?: string;
}) {
  const t = NOTE[tone];
  return (
    <View
      testID={testID}
      className={cn(
        'flex-row flex-wrap items-center gap-3.5 rounded-[12px] border px-5 py-4',
        t.box,
      )}
    >
      <Icon icon={icon} size={22} rawColor={t.icon} />
      <View className="min-w-[200px] flex-1">
        <Text weight="semibold" className={cn('text-[16px] leading-6', t.fg)}>
          {title}
        </Text>
        {text ? <Text className={cn('text-[14px] leading-5', t.fg)}>{text}</Text> : null}
      </View>
      {right ? <View className="flex-row flex-wrap gap-2">{right}</View> : null}
    </View>
  );
}

/** Pinned bar under a form: "2 unsaved changes", Discard, Save changes. */
export function SaveBar({
  text,
  unsaved = true,
  children,
  testID,
}: {
  text: string;
  /** False for a plain line ("Step 1 of 6"), without the amber dot. */
  unsaved?: boolean;
  children: ReactNode;
  testID?: string;
}) {
  const pad = usePagePad();
  return (
    <View
      testID={testID}
      className="min-h-[72px] flex-row items-center gap-3 border-t border-slate-200 bg-white py-3"
      style={{ paddingHorizontal: pad }}
    >
      {unsaved ? <Dot color={DOT.amber} /> : null}
      <Text
        weight={unsaved ? 'semibold' : 'regular'}
        numberOfLines={2}
        className={cn('min-w-0 flex-1 text-[14px] leading-5', !unsaved && 'text-slate-500')}
      >
        {text}
      </Text>
      {children}
    </View>
  );
}
