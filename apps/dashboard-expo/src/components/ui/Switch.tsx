/**
 * On/off switch from the redesign mockups (notices "Text guardians"): a 48x28 track, dark when
 * on and slate-300 when off, with a 22px white knob. With a label it is a full-width row, label
 * and hint on the left and the switch on the right; the whole row toggles.
 */
import { Pressable, View } from 'react-native';
import { cn } from '@/lib/utils';
import { Slide } from './Slide';
import { Text } from './Text';

export function Switch({
  value,
  onChange,
  label,
  description,
  disabled,
  testID,
  accessibilityLabel,
}: {
  value: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  testID?: string;
  /** Screen-reader name when there is no visible label. */
  accessibilityLabel?: string;
}) {
  const track = (
    <View
      className={cn(
        'web:transition-colors web:duration-200 h-7 w-12 shrink-0 rounded-full',
        value ? 'bg-primary' : 'bg-control',
      )}
    >
      <Slide
        x={value ? 23 : 3}
        width={22}
        top={3}
        height={22}
        className="rounded-full bg-white"
        style={{ boxShadow: '0 1px 2px rgba(15, 23, 42, 0.3)' }}
      />
    </View>
  );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      hitSlop={label ? undefined : 8}
      onPress={() => onChange(!value)}
      className={cn(
        label ? 'w-full flex-row items-center gap-3' : 'self-start',
        disabled && 'opacity-50',
      )}
    >
      {label ? (
        <View className="min-w-0 flex-1">
          <Text weight="semibold" className="text-[15px] leading-5">
            {label}
          </Text>
          {description ? (
            <Text size="xs" color="mutedForeground" className="text-[13px] leading-[17px]">
              {description}
            </Text>
          ) : null}
        </View>
      ) : null}
      {track}
    </Pressable>
  );
}
