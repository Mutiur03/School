/**
 * Floating add button at the bottom right of a phone list (holidays, events), as in the mockups:
 * a dark 56px pill with a plus and a label. Tablet and laptop keep the button in the page header.
 */
import { Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from './Icon';
import { Plus } from './icons';
import { Text } from './Text';

export function Fab({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="absolute z-20 min-h-14 flex-row items-center gap-2 rounded-[16px] bg-slate-900 pl-[18px] pr-[22px] active:opacity-80"
      style={{
        bottom: insets.bottom + 16,
        right: 16,
        boxShadow: '0 8px 20px rgba(15, 23, 42, 0.25)',
      }}
    >
      <Icon icon={Plus} size={20} rawColor="#ffffff" />
      <Text weight="semibold" className="text-[15px] text-white">
        {label}
      </Text>
    </Pressable>
  );
}
