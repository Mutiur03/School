/**
 * School identity shared by the phone drawer, the wide sidebar and the icon rail: the school's
 * logo (or an initials tile), its name and the role badge. 64px tall so its bottom border lines
 * up with the wide navbar's.
 */
import type { ReactNode } from 'react';
import { Image, View } from 'react-native';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { Building2 } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useNav } from '@/navigation/nav-context';
import { useTenant } from '@/tenant/TenantProvider';

/** "Lalbagh Pilot High School" -> "LP"; one word -> its first two letters. */
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

/** 40px school logo, or the school's initials on the primary colour. */
export function SchoolTile() {
  const { branding } = useTenant();
  const { platform, title } = useNav();
  if (platform) {
    return (
      <View
        accessibilityLabel={title}
        className="bg-primary h-10 w-10 items-center justify-center rounded-[10px]"
      >
        <Icon icon={Building2} size={20} color="primaryForeground" />
      </View>
    );
  }
  return branding.logoUrl ? (
    <Image
      source={{ uri: branding.logoUrl }}
      accessibilityLabel={branding.displayName}
      accessibilityIgnoresInvertColors
      className="h-10 w-10 rounded-lg"
    />
  ) : (
    <View
      accessibilityLabel={branding.displayName}
      className="bg-primary h-10 w-10 items-center justify-center rounded-lg"
    >
      <Text weight="bold" color="primaryForeground" size="sm">
        {initialsFor(branding.shortName ?? branding.displayName)}
      </Text>
    </View>
  );
}

export function SchoolHeader({ action }: { action: ReactNode }) {
  const { branding } = useTenant();
  const { title, platform } = useNav();
  return (
    <View
      testID="school-header"
      className="border-border h-16 flex-row items-center gap-3 border-b pl-4 pr-2"
    >
      <SchoolTile />
      {platform ? (
        <View className="min-w-0 flex-1">
          <Text weight="semibold" className="text-[16px] leading-5">
            {title}
          </Text>
          <Text className="text-[13px] leading-5 text-slate-500">{platform.sub}</Text>
        </View>
      ) : (
        <View className="min-w-0 flex-1 items-start gap-1">
          <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-5">
            {branding.displayName}
          </Text>
          <Badge label={title} variant="secondary" />
        </View>
      )}
      {action}
    </View>
  );
}
