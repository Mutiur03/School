/**
 * Dialog drawn to the redesign mockups (update prompt, attendance review, notices).
 * Phones: a bottom sheet with 20px top corners, a grab handle, a 20px title and the actions
 * stacked full width, main action on top. Wider screens: a borderless 18px-corner card with
 * 24px padding and right-aligned actions. No divider lines. The X only shows where there is no
 * footer to close from, or on the big xl/full form dialogs; the backdrop, Escape and Android
 * back still close every dialog.
 */
import { useRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { useTheme } from '@/theme/ThemeProvider';
import { AnimatedModal } from './AnimatedModal';
import { Icon } from './Icon';
import { XIcon } from './icons';
import { FormChain } from './form-chain';
import { KeyboardAwareScrollView } from './KeyboardAwareScrollView';
import { Text } from './Text';

const WIDTH = { md: 'max-w-md', lg: 'max-w-lg', xl: 'max-w-2xl', full: 'max-w-5xl' } as const;

export function CloseButton({ onPress, label = 'Close' }: { onPress: () => void; label?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      className="hover:bg-accent h-8 w-8 items-center justify-center rounded-md"
    >
      <Icon icon={XIcon} size={16} color="mutedForeground" />
    </Pressable>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'lg',
  footerLayout = 'stack',
  leading,
  testID,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof WIDTH;
  /** Phones stack footer actions full width; `row` keeps them in one line (photo viewer). */
  footerLayout?: 'stack' | 'row';
  /** Beside the title, e.g. the update prompt's icon tile. */
  leading?: ReactNode;
  testID?: string;
}) {
  const { shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const mobile = useBreakpoint() === 'mobile';
  // Callers clear their form state on close, so the card would empty out (and the title flip to
  // "Create…") during the fade/slide-out. Keep showing the last open content until it is gone.
  const lastOpen = useRef({ title, description, children, footer });
  if (open) lastOpen.current = { title, description, children, footer };
  ({ title, description, children, footer } = open
    ? { title, description, children, footer }
    : lastOpen.current);
  const showClose = !footer || size === 'xl' || size === 'full';
  return (
    <AnimatedModal visible={open} onRequestClose={onClose} variant={mobile ? 'sheet' : 'center'}>
      <KeyboardAvoidingView
        // Android is edge-to-edge (SDK 57), so the window no longer resizes for the keyboard:
        // lift the sheet with padding on both platforms so its footer stays above the keyboard.
        behavior={Platform.OS === 'web' ? undefined : 'padding'}
        className={cn('flex-1', mobile ? 'justify-end' : 'items-center justify-center p-6')}
      >
        <Pressable
          accessibilityLabel="Close dialog"
          className="absolute inset-0"
          onPress={onClose}
        />
        <View
          testID={testID}
          accessibilityViewIsModal
          className={cn(
            'bg-card w-full overflow-hidden',
            mobile ? 'max-h-[92%] rounded-t-[20px]' : cn('max-h-[90%] rounded-[18px]', WIDTH[size]),
          )}
          style={{ boxShadow: shadows.popover, paddingBottom: mobile ? insets.bottom : 0 }}
        >
          {mobile ? (
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              className="bg-control mt-2.5 h-1 w-10 self-center rounded-full"
            />
          ) : null}
          <View
            className={cn(
              'flex-row items-start justify-between gap-3',
              mobile ? 'px-5 pb-1 pt-3' : 'px-6 pb-1 pt-6',
            )}
          >
            {leading ? <View className="mr-0.5 shrink-0">{leading}</View> : null}
            <View className="min-w-0 flex-1 gap-1">
              <Text size="xl" weight="semibold" accessibilityRole="header" numberOfLines={2}>
                {title}
              </Text>
              {description ? (
                <Text color="mutedForeground" className="text-[15px] leading-[22px]">
                  {description}
                </Text>
              ) : null}
            </View>
            {showClose ? <CloseButton onPress={onClose} /> : null}
          </View>
          <KeyboardAwareScrollView
            frame="shrink"
            contentContainerClassName={cn('gap-4', mobile ? 'px-5 py-3' : 'px-6 py-3')}
          >
            <FormChain>{children}</FormChain>
          </KeyboardAwareScrollView>
          {footer ? (
            <View
              className={cn(
                'gap-2',
                mobile ? 'px-5 pb-5 pt-2' : 'px-6 pb-6 pt-3',
                mobile && footerLayout === 'stack'
                  ? 'flex-col-reverse'
                  : 'flex-row flex-wrap items-center justify-end',
              )}
            >
              {footer}
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </AnimatedModal>
  );
}
