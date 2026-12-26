/**
 * Shared pieces of Select / MultiSelect: the input-styled trigger and the option list.
 * The list is a native-feeling bottom sheet on phones (drag handle, 48px rows, 16px text, a search
 * field once there are more than 8 options, safe-area padding) and a menu under its field on wider
 * screens. Tapping outside, Esc or the Android back button closes it.
 */
import { createContext, useContext, useState, type ReactNode, type Ref } from 'react';
import { Pressable, View } from 'react-native';
import { AnimatedModal } from './AnimatedModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { useTheme } from '@/theme/ThemeProvider';
import {
  controlBorderInset,
  controlClassName,
  controlFrameStyle,
  controlPadX,
  useControlTouch,
  WEB_NO_OUTLINE,
  type ControlState,
} from './control';
import { Icon } from './Icon';
import { AlertCircle, ChevronDown } from './icons';
import { PopoverCard, type usePopover } from './Popover';
import { ScrollView } from './ScrollView';
import { SearchInput } from './SearchInput';
import { Text } from './Text';

/** Selects inside get a compact trigger with a lighter border (set by PageLayout's title accessory). */
export const QuietSelectContext = createContext(false);

/** Lists longer than this get a search field in the sheet. */
export const SEARCH_THRESHOLD = 8;

export function SelectTrigger({
  text,
  placeholder,
  label,
  size,
  open,
  invalid,
  disabled,
  className,
  testID,
  onPress,
  ref,
}: {
  ref?: Ref<View>;
  text: string | undefined;
  placeholder: string;
  label: string;
  size: 'default' | 'sm';
  open: boolean;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
  testID?: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const touch = useControlTouch();
  const [focused, setFocused] = useState(false);
  const quiet = useContext(QuietSelectContext);
  const control: ControlState = {
    size: size === 'sm' || quiet ? 'sm' : 'md',
    quiet,
    touch,
    focused: focused || open,
    invalid,
    disabled,
  };
  return (
    <Pressable
      ref={ref}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={text ?? placeholder}
      accessibilityState={{ disabled: !!disabled, expanded: open }}
      aria-invalid={invalid || undefined}
      disabled={disabled}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      className={cn(
        'flex-row items-center justify-between gap-2',
        controlClassName(control),
        className,
      )}
      style={[
        controlFrameStyle(colors, control),
        { paddingHorizontal: controlPadX(control) - controlBorderInset(control) },
        WEB_NO_OUTLINE,
      ]}
    >
      <Text
        size={touch && size !== 'sm' && !quiet ? 'base' : 'sm'}
        weight={size === 'sm' || quiet ? 'medium' : 'regular'}
        color={text ? (disabled ? 'mutedForeground' : 'foreground') : 'mutedForeground'}
        numberOfLines={1}
        className="shrink"
      >
        {text ?? placeholder}
      </Text>
      <View className="flex-row items-center gap-1.5">
        {invalid ? <Icon icon={AlertCircle} size={16} color="destructive" /> : null}
        <Icon icon={ChevronDown} size={touch ? 18 : 16} color="mutedForeground" />
      </View>
    </Pressable>
  );
}

export function OptionSheet<O extends { label: string }>({
  pop,
  title,
  options,
  renderOption,
  empty,
  footer,
}: {
  /** From usePopover(), with its ref on the field the list belongs to. */
  pop: ReturnType<typeof usePopover>;
  title: string;
  options: readonly O[];
  renderOption: (o: O, rowClassName: string, textSize: 'sm' | 'base') => ReactNode;
  empty?: string;
  footer?: ReactNode;
}) {
  const { shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const sheet = useBreakpoint() === 'mobile';
  const touch = useControlTouch();
  const [query, setQuery] = useState('');
  const searchable = options.length > SEARCH_THRESHOLD;
  const q = query.trim().toLowerCase();
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  const close = () => {
    setQuery('');
    pop.close();
  };
  const row = cn(
    'hover:bg-accent active:bg-accent flex-row items-center rounded-md px-3',
    touch ? 'min-h-12 gap-3 py-3' : 'gap-2 py-2.5',
  );
  const search = searchable ? (
    <SearchInput
      full
      value={query}
      onChangeText={setQuery}
      placeholder="Search…"
      label={`Search ${title}`}
    />
  ) : null;
  const list = (
    <ScrollView
      contentContainerClassName={sheet ? 'p-1' : undefined}
      keyboardShouldPersistTaps="handled"
    >
      {shown.length === 0 ? (
        <Text size="sm" color="mutedForeground" className="px-3 py-3">
          {q ? 'No matches.' : (empty ?? 'Nothing to choose from yet.')}
        </Text>
      ) : null}
      {shown.map((o) => renderOption(o, row, touch ? 'base' : 'sm'))}
    </ScrollView>
  );
  if (!sheet) {
    return (
      <PopoverCard
        pop={{ ...pop, close }}
        // As wide as its field; a small filter still gets room for its options.
        width={Math.max(pop.anchor?.w ?? 0, 220)}
        maxHeight={360}
        label={title}
      >
        {search ? <View className="pb-1.5">{search}</View> : null}
        {list}
        {footer}
      </PopoverCard>
    );
  }
  return (
    <AnimatedModal visible={pop.isOpen} variant="sheet" scrimOpacity={0.4} onRequestClose={close}>
      <View className="flex-1 justify-end">
        <Pressable accessibilityLabel="Close list" className="absolute inset-0" onPress={close} />
        <View
          className="border-border bg-popover max-h-[80%] w-full overflow-hidden rounded-t-2xl border"
          style={{ boxShadow: shadows.popover, paddingBottom: insets.bottom }}
        >
          <View
            className="items-center pt-2"
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            <View className="h-1 w-10 rounded-full bg-gray-300" />
          </View>
          <View className="border-border gap-3 border-b px-4 pb-3 pt-2">
            <Text size="base" weight="semibold" accessibilityRole="header">
              {title}
            </Text>
            {search}
          </View>
          {list}
          {footer}
        </View>
      </View>
    </AnimatedModal>
  );
}
