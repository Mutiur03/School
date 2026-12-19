/**
 * Small pieces shared by the Settings page's laptop, tablet and phone layouts (settings mockup):
 * cards with an icon header, label/value rows, status pills, the school logo tile and the
 * phone's grouped list rows.
 */
import type { ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { ChevronRight, Info } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { initialsFor } from '@/components/layout/SchoolHeader';
import { cn } from '@/lib/utils';
import type { PillTone } from './model';

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <View className={cn('border-border bg-card overflow-hidden rounded-xl border', className)}>
      {children}
    </View>
  );
}

/** Icon tile, title and an optional line under it, as at the top of each laptop card. */
export function CardHead({
  icon,
  title,
  sub,
  right,
}: {
  icon: LucideIcon;
  title: string;
  sub?: string;
  right?: ReactNode;
}) {
  return (
    <View className="flex-row items-center gap-3 px-4 py-3.5">
      <IconTile icon={icon} />
      <View className="min-w-0" style={{ flex: 1 }}>
        <Text size="base" weight="semibold" accessibilityRole="header">
          {title}
        </Text>
        {sub ? (
          <Text size="sm" color="mutedForeground">
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function IconTile({
  icon,
  size = 36,
  danger,
}: {
  icon: LucideIcon;
  size?: number;
  danger?: boolean;
}) {
  return (
    <View
      aria-hidden
      className={cn(
        'items-center justify-center',
        size >= 36 ? 'rounded-[10px]' : 'rounded-[9px]',
        danger ? 'bg-red-50' : 'bg-muted',
      )}
      style={{ width: size, height: size }}
    >
      <Icon icon={icon} size={size >= 36 ? 18 : 17} rawColor={danger ? '#b91c1c' : '#334155'} />
    </View>
  );
}

/** Small caps label above a group ("MORE SETTINGS"). */
export function GroupLabel({ children, className }: { children: string; className?: string }) {
  return (
    <Text
      size="xs"
      weight="semibold"
      color="mutedForeground"
      accessibilityRole="header"
      className={cn('tracking-wider', className)}
    >
      {children}
    </Text>
  );
}

/** One label / value line with a hairline above it. */
export function KV({
  label,
  value,
  width = 150,
  first,
}: {
  label: string;
  value: ReactNode;
  width?: number;
  first?: boolean;
}) {
  return (
    <View
      className={cn('flex-row items-center gap-3 py-2', first ? '' : 'border-t border-slate-100')}
    >
      <Text size="sm" color="mutedForeground" style={{ width }}>
        {label}
      </Text>
      <View className="min-w-0 flex-row flex-wrap items-center gap-2" style={{ flex: 1 }}>
        {typeof value === 'string' ? (
          <Text size="sm" weight="medium" tabular selectable>
            {value}
          </Text>
        ) : (
          value
        )}
      </View>
    </View>
  );
}

const PILL: Record<PillTone | 'red', string> = {
  green: 'bg-green-100',
  grey: 'bg-slate-100',
  amber: 'bg-amber-100',
  red: 'bg-red-50',
};
const PILL_TEXT: Record<PillTone | 'red', string> = {
  green: 'text-green-800',
  grey: 'text-slate-600',
  amber: 'text-amber-800',
  red: 'text-red-700',
};

export function Pill({ label, tone }: { label: string; tone: PillTone | 'red' }) {
  return (
    <View className={cn('rounded-full px-2 py-0.5', PILL[tone])}>
      <Text size="xs" weight="semibold" className={PILL_TEXT[tone]}>
        {label}
      </Text>
    </View>
  );
}

/** The school's logo, or its initials on a dark tile. */
export function SchoolLogo({
  uri,
  name,
  size = 56,
}: {
  uri: string | null;
  name: string;
  size?: number;
}) {
  const radius = size >= 64 ? 16 : 14;
  return uri ? (
    <Image
      source={{ uri }}
      accessibilityLabel={name}
      accessibilityIgnoresInvertColors
      style={{ width: size, height: size, borderRadius: radius }}
    />
  ) : (
    <View
      accessibilityLabel={name}
      className="items-center justify-center bg-slate-900"
      style={{ width: size, height: size, borderRadius: radius }}
    >
      <Text weight="bold" color="background" size={size >= 64 ? 'xl' : 'lg'}>
        {initialsFor(name)}
      </Text>
    </View>
  );
}

/** A phone list row: icon tile, title, a grey line and a chevron. */
export function ListRow({
  icon,
  title,
  sub,
  right,
  chevron = true,
  danger,
  first,
  onPress,
  accessibilityLabel,
  testID,
}: {
  icon: LucideIcon;
  title: string;
  sub?: string;
  right?: ReactNode;
  chevron?: boolean;
  danger?: boolean;
  first?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const body = (
    <>
      <IconTile icon={icon} size={32} danger={danger} />
      <View className="min-w-0" style={{ flex: 1 }}>
        <Text
          weight="semibold"
          className={cn('text-[15px]', danger ? 'text-red-700' : 'text-foreground')}
        >
          {title}
        </Text>
        {sub ? (
          <Text size="sm" color="mutedForeground" tabular numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
      {chevron ? <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" /> : null}
    </>
  );
  const cls = cn(
    'min-h-14 flex-row items-center gap-3 px-3.5 py-2',
    first ? '' : 'border-t border-slate-100',
  );
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      className={cn(cls, 'active:bg-accent hover:bg-accent')}
      testID={testID}
    >
      {body}
    </Pressable>
  ) : (
    <View className={cls} testID={testID}>
      {body}
    </View>
  );
}

/** Blue note with a bold lead, as under the school profile. */
export function InfoNote({ lead, children }: { lead: string; children: string }) {
  return (
    <View
      accessibilityRole="text"
      className="flex-row gap-2.5 rounded-[10px] border border-blue-200 bg-blue-50 px-3 py-2.5"
    >
      <Icon icon={Info} size={16} rawColor="#1e3a8a" />
      <Text size="sm" className="min-w-0 text-blue-900" style={{ flex: 1 }}>
        <Text size="sm" weight="semibold" className="text-blue-900">
          {lead}
        </Text>{' '}
        {children}
      </Text>
    </View>
  );
}
