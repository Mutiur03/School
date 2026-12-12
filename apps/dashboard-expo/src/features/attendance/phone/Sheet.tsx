/** Bottom sheet used by the phone attendance screens (class picker, review, more actions). */
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';

export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  testID,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  testID?: string;
}) {
  const { shadows } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <AnimatedModal visible={open} variant="sheet" scrimOpacity={0.45} onRequestClose={onClose}>
      <View className="flex-1 justify-end">
        <Pressable accessibilityLabel="Close" className="absolute inset-0" onPress={onClose} />
        <View
          testID={testID}
          accessibilityViewIsModal
          className="bg-popover gap-3 rounded-t-2xl px-4 pt-2"
          style={{ boxShadow: shadows.popover, paddingBottom: insets.bottom + 16 }}
        >
          <View className="bg-border h-1 w-10 self-center rounded-full" />
          <View>
            <Text size="lg" weight="semibold" accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? (
              <Text size="sm" color="mutedForeground">
                {subtitle}
              </Text>
            ) : null}
          </View>
          {children}
        </View>
      </View>
    </AnimatedModal>
  );
}
