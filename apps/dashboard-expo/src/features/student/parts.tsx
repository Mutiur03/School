/** Cards, figures and rows shared by the student pages (home, attendance, results, my profile). */
import type { ReactNode } from 'react';
import { Image, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { TriangleAlert } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { Card, SectionTitle, TextLink } from '@/features/overview/parts';
import { cn } from '@/lib/utils';
import type { NavHref } from '@/navigation/nav-items';

export const FLEX = { flex: 1 } as const;
export const GREEN = '#009966';
export const RED = '#e7000b';
export const AMBER = '#f59e0b';

/** Card with its heading inside, on every size. */
export function Box({
  title,
  sub,
  right,
  wide,
  children,
  testID,
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
  wide: boolean;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <Card>
      <View testID={testID}>
        <View
          className={cn(
            'flex-row items-center gap-3 border-b border-slate-100',
            wide ? 'min-h-14 px-5 py-3' : 'min-h-[50px] px-4 py-2.5',
          )}
        >
          <View className="min-w-0 gap-0.5" style={FLEX}>
            <Text
              weight="semibold"
              accessibilityRole="header"
              className={wide ? 'text-[17px] leading-6' : 'text-[16px] leading-6'}
            >
              {title}
            </Text>
            {sub ? <Text className="text-[13px] leading-[18px] text-slate-500">{sub}</Text> : null}
          </View>
          {right}
        </View>
        {children}
      </View>
    </Card>
  );
}

/** A part of a page: its heading sits in the card on wide screens and above it on phones. */
export function Section({
  title,
  link,
  to,
  wide,
  children,
  testID,
}: {
  title: string;
  link?: string;
  to?: NavHref;
  wide: boolean;
  children: ReactNode;
  testID?: string;
}) {
  const more = link && to ? <TextLink label={link} to={to} /> : undefined;
  if (wide)
    return (
      <Box title={title} right={more} wide testID={testID}>
        {children}
      </Box>
    );
  return (
    <View className="gap-2" testID={testID}>
      {/* The same height with or without a link. */}
      <View className="min-h-8 justify-center">
        <SectionTitle title={title} wide={false}>
          {more}
        </SectionTitle>
      </View>
      <Card>{children}</Card>
    </View>
  );
}

/** A small label over a large value; `dot` ties it to its colour in the bar. */
export function Figure({
  label,
  value,
  dot,
  tone,
}: {
  label: string;
  value: string | number;
  dot?: string;
  tone?: 'red' | 'green';
}) {
  return (
    <View className="min-w-0" style={FLEX} accessible accessibilityLabel={`${label}: ${value}`}>
      <View className="flex-row items-center gap-1.5">
        {dot ? <View className="h-2 w-2 rounded-full" style={{ backgroundColor: dot }} /> : null}
        <Text size="xs" weight="medium" numberOfLines={1} className="text-slate-500">
          {label}
        </Text>
      </View>
      <Text
        weight="semibold"
        tabular
        numberOfLines={1}
        className={cn(
          'text-2xl leading-[30px]',
          tone === 'red' && 'text-red-700',
          tone === 'green' && 'text-emerald-800',
        )}
      >
        {value}
      </Text>
    </View>
  );
}

/** Quiet line in a card that has nothing to show. */
export function EmptyLine({ children }: { children: string }) {
  return <Text className="px-4 py-[18px] text-[14px] leading-5 text-slate-500">{children}</Text>;
}

/** One part of a page couldn't be read while the rest could. */
export function FailedLine({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <View className="flex-row items-center gap-3 px-4 py-3" accessibilityRole="alert">
      <Text className="min-w-0 text-[14px] leading-5 text-slate-500" style={FLEX}>
        {text}
      </Text>
      <Button variant="outline" size="sm" label="Try again" onPress={onRetry} />
    </View>
  );
}

/** An icon, a title and a line in the middle of a card: nothing here yet, or it didn't load. */
export function MessageCard({
  icon = TriangleAlert,
  title,
  text,
  action,
  alert,
  testID,
}: {
  icon?: LucideIcon;
  title: string;
  text: string;
  action?: ReactNode;
  alert?: boolean;
  testID?: string;
}) {
  return (
    <Card>
      <View
        accessibilityRole={alert ? 'alert' : undefined}
        testID={testID}
        className="items-center gap-3 px-5 py-12"
      >
        <View className="h-14 w-14 items-center justify-center rounded-full bg-slate-100">
          <Icon icon={icon} size={24} rawColor="#475569" />
        </View>
        <View className="gap-1">
          <Text weight="bold" className="text-center text-[18px] leading-[26px]">
            {title}
          </Text>
          <Text className="max-w-[440px] text-center text-[14px] leading-5 text-slate-500">
            {text}
          </Text>
        </View>
        {action}
      </View>
    </Card>
  );
}

export function LoadError({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <MessageCard
      alert
      testID="error-state"
      title={title}
      text="Check the internet and try again."
      action={<Button size="lg" label="Try again" onPress={onRetry} />}
    />
  );
}

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';

/** Passport-shaped photo (7:9, as the office uploads it), or the initials. */
export function StudentPhoto({
  name,
  url,
  width,
}: {
  name: string;
  url: string | null;
  width: number;
}) {
  const size = { width, height: Math.round((width * 9) / 7) };
  const shape = cn(
    'shrink-0 overflow-hidden border border-slate-200',
    width > 70 ? 'rounded-[12px]' : 'rounded-[8px]',
  );
  if (url)
    return (
      <Image
        source={{ uri: url }}
        accessibilityLabel={name}
        className={shape}
        style={size}
        resizeMode="cover"
      />
    );
  return (
    <View className={cn(shape, 'items-center justify-center bg-blue-100')} style={size}>
      <Text
        weight="semibold"
        className="text-blue-900"
        style={{ fontSize: Math.round(width * 0.32), lineHeight: Math.round(width * 0.4) }}
      >
        {initialsOf(name)}
      </Text>
    </View>
  );
}

/** "Class Eight · Section A · Roll 7", with the group when the section isn't already named so. */
export function classLine(
  p: { class: number; section: string; roll: number; group: string | null },
  label: (cls: number) => string,
): string {
  const section = p.section && p.section !== 'ALL' ? p.section : '';
  return [
    label(p.class),
    section ? `Section ${section}` : '',
    p.group && p.group.toLowerCase() !== section.toLowerCase() ? p.group : '',
    `Roll ${p.roll}`,
  ]
    .filter(Boolean)
    .join(' · ');
}
