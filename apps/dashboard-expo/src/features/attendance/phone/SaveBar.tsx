/**
 * Save bar: progress on the left, "Review & save" on the right. `docked` (phones) is a full-width
 * bar at the bottom of the screen, above the tab bar; otherwise it floats as a rounded card over
 * the page (tablets held upright).
 */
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
  onDiscard,
  label = 'Review & save',
  testID,
  docked = false,
}: {
  title: string;
  detail?: string | null;
  warn?: boolean;
  disabled?: boolean;
  onPress: () => void;
  /** Adds a Discard button beside the main one. */
  onDiscard?: () => void;
  label?: string;
  testID?: string;
  docked?: boolean;
}) {
  const { shadows } = useTheme();
  const inner = (
    <>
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
      {onDiscard ? (
        <Button
          testID={testID ? `${testID}-discard` : undefined}
          variant="ghost"
          size="lg"
          label="Discard"
          onPress={onDiscard}
        />
      ) : null}
      <Button size="lg" className="h-12" label={label} disabled={disabled} onPress={onPress} />
    </>
  );
  if (docked)
    return (
      <View
        testID={testID}
        accessibilityRole="toolbar"
        accessibilityLabel={title}
        className="border-border bg-card flex-row items-center gap-3 border-t py-2.5 pl-4 pr-3"
        style={{ boxShadow: '0 -4px 12px rgba(15, 23, 42, 0.06)' }}
      >
        {inner}
      </View>
    );
  return (
    <View pointerEvents="box-none" className="absolute inset-x-0 bottom-0 px-3 pb-3">
      <View
        testID={testID}
        accessibilityRole="toolbar"
        accessibilityLabel={title}
        className="border-border bg-card flex-row items-center gap-3 rounded-2xl border py-2.5 pl-4 pr-2.5"
        style={{ boxShadow: shadows.popover }}
      >
        {inner}
      </View>
    </View>
  );
}
