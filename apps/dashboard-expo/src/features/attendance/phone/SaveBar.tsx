/** Phone save bar pinned above the tab bar: progress on the left, "Review & save" on the right. */
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';

export function SaveBar({
  title,
  detail,
  warn,
  disabled,
  onPress,
  label = 'Review & save',
  testID,
}: {
  title: string;
  detail?: string | null;
  warn?: boolean;
  disabled?: boolean;
  onPress: () => void;
  label?: string;
  testID?: string;
}) {
  const { shadows } = useTheme();
  return (
    <View pointerEvents="box-none" className="absolute inset-x-0 bottom-0 px-3 pb-3">
      <View
        testID={testID}
        accessibilityRole="toolbar"
        accessibilityLabel={title}
        className="border-border bg-card flex-row items-center gap-3 rounded-2xl border py-2.5 pl-4 pr-2.5"
        style={{ boxShadow: shadows.popover }}
      >
        <View className="min-w-0 flex-1">
          <Text size="base" weight="semibold" tabular numberOfLines={1}>
            {title}
          </Text>
          {detail ? (
            <Text size="xs" tabular className={warn ? 'text-amber-700' : 'text-slate-500'}>
              {detail}
            </Text>
          ) : null}
        </View>
        <Button size="lg" className="h-12" label={label} disabled={disabled} onPress={onPress} />
      </View>
    </View>
  );
}
