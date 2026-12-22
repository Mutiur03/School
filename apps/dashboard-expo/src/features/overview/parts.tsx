/** Cards, rows and headings shared by the admin home and the teacher home. */
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { ChevronRight, WifiOff } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { linkProps } from '@/navigation/linkProps';
import type { NavHref } from '@/navigation/nav-items';
import { useTheme } from '@/theme/ThemeProvider';
import { dateLine, greeting } from './model';

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  const { shadows } = useTheme();
  return (
    <View
      className={cn('border-border bg-card overflow-hidden rounded-xl border', className)}
      style={{ boxShadow: shadows.sm }}
    >
      {children}
    </View>
  );
}

export function SectionTitle({
  title,
  wide,
  children,
}: {
  title: string;
  wide: boolean;
  children?: ReactNode;
}) {
  return (
    <View className="flex-row items-center justify-between gap-2">
      <Text
        accessibilityRole="header"
        weight="semibold"
        className={wide ? 'text-[17px] leading-6' : 'text-base leading-[22px]'}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export function TextLink({
  label,
  to,
  chevron,
}: {
  label: string;
  to: NavHref;
  chevron?: boolean;
}) {
  const router = useRouter();
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      accessibilityRole="link"
      {...linkProps(to, () => router.navigate(to))}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      hitSlop={8}
      className="min-h-8 flex-row items-center gap-0.5"
    >
      <Text
        size="sm"
        weight="medium"
        color={hovered ? 'foreground' : 'mutedForeground'}
        className="text-[13px]"
      >
        {label}
      </Text>
      {chevron ? (
        <Icon icon={ChevronRight} size={14} color={hovered ? 'foreground' : 'mutedForeground'} />
      ) : null}
    </Pressable>
  );
}

export function Row({
  onPress,
  href,
  first,
  className,
  label,
  children,
  role = 'button',
}: {
  onPress?: () => void;
  href?: Parameters<typeof linkProps>[0];
  first: boolean;
  className?: string;
  label?: string;
  children: ReactNode;
  role?: 'button' | 'link';
}) {
  const inner = cn('flex-row items-center gap-3', !first && 'border-border border-t', className);
  if (!onPress) return <View className={inner}>{children}</View>;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      {...(href ? linkProps(href, onPress) : { onPress })}
      className={cn(inner, 'hover:bg-muted/50 active:bg-muted/60')}
    >
      {children}
    </Pressable>
  );
}

export function Greeting({ now, sub, wide }: { now: Date; sub: string; wide: boolean }) {
  return (
    <View className="gap-0.5">
      <Text color="mutedForeground" className={wide ? 'text-sm' : 'text-[13px] leading-[18px]'}>
        {dateLine(now)}
      </Text>
      <Text
        accessibilityRole="header"
        weight="semibold"
        className={wide ? 'text-[28px] leading-[34px]' : 'text-2xl leading-[30px]'}
      >
        {greeting(now)}
      </Text>
      <Text
        color="mutedForeground"
        tabular
        className={wide ? 'text-sm' : 'text-[13px] leading-[18px]'}
      >
        {sub}
      </Text>
    </View>
  );
}

export function WideListCard({
  title,
  link,
  to,
  children,
  className,
}: {
  title: string;
  link?: string;
  to?: NavHref;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <View className="border-border min-h-[57px] flex-row items-center justify-between border-b px-4 py-3">
        <Text accessibilityRole="header" weight="semibold" className="text-[17px] leading-6">
          {title}
        </Text>
        {link && to ? <TextLink label={link} to={to} /> : null}
      </View>
      {children}
    </Card>
  );
}

/** "8:40 AM", the time of the figures on screen. */
export const timeOf = (at: number) =>
  new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export function OfflineBanner({
  at,
  onRetry,
  text,
}: {
  at: number;
  onRetry: () => void;
  /** Default: "Couldn't refresh. Showing figures from 8:40 AM." */
  text?: string;
}) {
  return (
    <View
      role="alert"
      testID="overview-offline"
      className="flex-row items-center gap-2.5 border-b border-amber-200 bg-amber-50 py-2 pl-3.5 pr-3"
    >
      <Icon icon={WifiOff} size={18} rawColor="#973c00" />
      <Text size="sm" className="flex-1 text-[13px]" style={{ color: '#973c00' }}>
        {text ?? `Couldn't refresh. Showing figures from ${timeOf(at)}.`}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        className="bg-card min-h-9 justify-center rounded-[10px] border border-amber-200 px-3"
      >
        <Text weight="semibold" className="text-[13px]" style={{ color: '#973c00' }}>
          Retry
        </Text>
      </Pressable>
    </View>
  );
}
