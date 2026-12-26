/**
 * Three-dot "more actions" button for table rows: keeps the Actions column to one or two icons.
 * Opens a bottom sheet on phones, titled with the row (e.g. the student's name), and a menu under
 * the button on wider screens (same as the Select list). Destructive items are red and sit last.
 */
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { useTheme } from '@/theme/ThemeProvider';
import { AnimatedModal } from './AnimatedModal';
import { Icon, type LucideIcon } from './Icon';
import { Ellipsis } from './icons';
import { PopoverCard, usePopover } from './Popover';
import { Text } from './Text';

export interface RowMenuItem {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

export function RowMenu({
  title,
  items,
  testID,
  buttonClassName,
}: {
  /** What the menu is for, shown as its heading and in the button's label. */
  title: string;
  items: readonly RowMenuItem[];
  testID?: string;
  /** Replaces the 32px table-row button (e.g. a 40px bordered page-header button). */
  buttonClassName?: string;
}) {
  const pop = usePopover();
  const { colors, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const sheet = useBreakpoint() === 'mobile';
  const rows = items.map((it) => (
    <Pressable
      key={it.label}
      accessibilityRole="menuitem"
      accessibilityState={{ disabled: !!it.disabled }}
      disabled={it.disabled}
      onPress={() => {
        pop.close();
        it.onPress();
      }}
      className={cn(
        'flex-row items-center gap-3 rounded-md px-3',
        sheet ? 'min-h-12 py-3' : 'min-h-10 py-2',
        it.disabled ? 'opacity-50' : 'hover:bg-accent active:bg-accent',
      )}
    >
      <Icon
        icon={it.icon}
        size={sheet ? 18 : 16}
        color={it.destructive ? 'destructive' : 'mutedForeground'}
      />
      <Text
        size={sheet ? 'base' : 'sm'}
        color={it.destructive ? 'destructive' : 'popoverForeground'}
      >
        {it.label}
      </Text>
    </Pressable>
  ));
  return (
    <>
      <Pressable
        ref={pop.ref}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`More actions for ${title}`}
        accessibilityState={{ expanded: pop.isOpen }}
        onPress={pop.open}
        className={
          buttonClassName ?? 'hover:bg-accent h-8 w-8 items-center justify-center rounded-md'
        }
      >
        <Icon
          icon={Ellipsis}
          size={buttonClassName ? 18 : 16}
          rawColor={buttonClassName ? '#0f172a' : colors.mutedForeground}
        />
      </Pressable>
      {sheet ? (
        <AnimatedModal
          visible={pop.isOpen}
          variant="sheet"
          scrimOpacity={0.4}
          onRequestClose={pop.close}
        >
          <View className="flex-1 justify-end">
            <Pressable
              accessibilityLabel="Close menu"
              className="absolute inset-0"
              onPress={pop.close}
            />
            <View
              accessibilityRole="menu"
              className="border-border bg-popover w-full overflow-hidden rounded-t-2xl border"
              style={{ boxShadow: shadows.popover, paddingBottom: insets.bottom }}
            >
              <View className="items-center pt-2" importantForAccessibility="no">
                <View className="h-1 w-10 rounded-full bg-gray-300" />
              </View>
              <View className="border-border border-b px-4 py-3">
                <Text size="base" weight="semibold" numberOfLines={1}>
                  {title}
                </Text>
              </View>
              <View className="p-1">{rows}</View>
            </View>
          </View>
        </AnimatedModal>
      ) : (
        <PopoverCard pop={pop} width={260} align="right" label={title} role="menu">
          {rows}
        </PopoverCard>
      )}
    </>
  );
}
