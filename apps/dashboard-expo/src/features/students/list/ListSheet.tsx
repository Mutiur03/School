/**
 * Bottom sheet for the phone student list: grab handle, title (with an optional button on the
 * right, e.g. "Clear all"), a body that scrolls when tall, and an optional footer that stays put.
 */
import type { ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';

export function ListSheet({
  open,
  onClose,
  title,
  subtitle,
  headerRight,
  header,
  footer,
  children,
  testID,
}: {
  open: boolean;
  onClose: () => void;
  /** Title row; leave out when `header` draws its own (the student sheet). */
  title?: string;
  subtitle?: string;
  headerRight?: ReactNode;
  /** Fixed part above the scrolling body (student header, call buttons, tabs). */
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  return (
    <AnimatedModal visible={open} variant="sheet" scrimOpacity={0.45} onRequestClose={onClose}>
      <View className="flex-1 justify-end">
        <Pressable accessibilityLabel="Close" className="absolute inset-0" onPress={onClose} />
        <View
          testID={testID}
          accessibilityViewIsModal
          className="rounded-t-[20px] bg-white"
          style={{
            maxHeight: win.height - insets.top - 24,
            paddingBottom: footer ? 0 : insets.bottom + 12,
            boxShadow: '0 -12px 32px -12px rgba(15, 23, 42, 0.35)',
          }}
        >
          <View
            className="h-1 w-10 self-center rounded-full bg-slate-300"
            style={{ marginTop: 8 }}
          />
          <View className="gap-3.5 px-4 pb-3 pt-3">
            {title ? (
              <View className="flex-row items-center gap-2">
                <View className="min-w-0 flex-1">
                  <Text weight="semibold" accessibilityRole="header" className="text-lg leading-6">
                    {title}
                  </Text>
                  {subtitle ? <Text className="text-sm text-slate-500">{subtitle}</Text> : null}
                </View>
                {headerRight}
              </View>
            ) : null}
            {header}
          </View>
          <ScrollView className="shrink" contentContainerClassName="px-4 pb-2">
            {children}
          </ScrollView>
          {footer ? (
            <View
              className="flex-row gap-2 border-t border-slate-200 px-4 pt-3"
              style={{ paddingBottom: insets.bottom + 12 }}
            >
              {footer}
            </View>
          ) : null}
        </View>
      </View>
    </AnimatedModal>
  );
}

/** A full-width sheet button: dark (primary) or outlined. */
export function SheetButton({
  label,
  onPress,
  primary,
  danger,
  disabled,
  grow,
  testID,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  grow?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'min-h-[52px] items-center justify-center rounded-[12px] px-4 active:opacity-80',
        grow && 'flex-1',
        primary
          ? 'bg-slate-900'
          : danger
            ? 'border border-[#ffc9c9] bg-white'
            : 'border border-slate-300 bg-white',
        disabled && 'opacity-50',
      )}
    >
      <Text
        weight="semibold"
        className="text-[15px]"
        style={{ color: primary ? '#ffffff' : danger ? '#c10007' : '#0f172a' }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
