/** Phones: the super admin pages that are not tabs, the app sign-in code and Log out. */
import { Pressable, View } from 'react-native';
import { UserMenu } from '@/components/layout/UserMenu';
import { Icon } from '@/components/ui/Icon';
import { ChevronRight, ClipboardList, History, Layers, Smartphone } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { Card } from '@/features/platform/kit';
import { PlatformPage } from '@/features/platform/look';
import { CodeCard } from '@/features/platform/PlatformCodeDialog';
import { PLATFORM_LINKS as L } from '@/features/platform/routes';
import { useGuardedNavigate } from '@/navigation/LeaveGuard';
import { cn } from '@/lib/utils';

const ROWS = [
  { ...L.classes, icon: Layers, sub: 'Which classes each school runs' },
  { ...L.examTypes, icon: ClipboardList, sub: 'One list for every school' },
  { ...L.appUsage, icon: Smartphone, sub: 'Who uses the app and which version' },
  { ...L.activity, icon: History, sub: 'Who did what in every school' },
];

export default function PlatformMoreScreen() {
  const navigate = useGuardedNavigate();
  return (
    <PlatformPage title="More">
      <Card flush>
        {ROWS.map((r, i) => (
          <Pressable
            key={r.id}
            testID={`more-${r.id}`}
            accessibilityRole="link"
            onPress={() => navigate(r.href)}
            className={cn(
              'min-h-16 flex-row items-center gap-3.5 px-4 py-2 active:bg-slate-50',
              i > 0 && 'border-t border-slate-100',
            )}
          >
            <View className="h-9 w-9 items-center justify-center rounded-[10px] bg-slate-100">
              <Icon icon={r.icon} size={18} rawColor="#475569" />
            </View>
            <View className="min-w-0 flex-1">
              <Text weight="semibold" className="text-[15px] leading-5">
                {r.label}
              </Text>
              <Text className="text-[13px] leading-[18px] text-slate-500">{r.sub}</Text>
            </View>
            <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
          </Pressable>
        ))}
      </Card>
      <CodeCard />
      <Card flush className="p-1.5">
        <UserMenu placement="sheet" trigger="row" />
      </Card>
    </PlatformPage>
  );
}
