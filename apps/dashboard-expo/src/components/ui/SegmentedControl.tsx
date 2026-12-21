/**
 * Segmented control from the redesign mockups (attendance Today / Month sheet, notices When):
 * a grey track with 3-4px padding and 12px corners; the chosen segment is a white 9px-corner
 * pill with a light shadow, the others muted text. `fill` stretches the segments to equal
 * widths (form fields); otherwise it hugs its labels (page headers). `size`: md is the 38px
 * header control, sm the 36px toolbar one (attendance Class view / Roll call, 10px track), lg the
 * 42px phone one (attendance List / Roll call).
 */
import { Pressable, View } from 'react-native';
import { cn } from '@/lib/utils';
import { Text } from './Text';

export interface Segment<T extends string> {
  value: T;
  label: string;
  testID?: string;
}

export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  fill,
  size = 'md',
  accessibilityLabel,
  className,
}: {
  segments: readonly Segment<T>[];
  value: T;
  onChange: (next: T) => void;
  fill?: boolean;
  size?: 'sm' | 'md' | 'lg';
  accessibilityLabel?: string;
  className?: string;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      className={cn(
        'bg-muted flex-row gap-1 p-1',
        size === 'sm' ? 'rounded-[10px]' : 'rounded-[12px]',
        fill ? 'self-stretch' : 'self-start',
        className,
      )}
    >
      {segments.map((s) => {
        const on = s.value === value;
        return (
          <Pressable
            key={s.value}
            testID={s.testID}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, checked: on }}
            onPress={() => onChange(s.value)}
            className={cn(
              'items-center justify-center',
              size === 'sm'
                ? 'min-h-[36px] rounded-[8px] px-3.5'
                : size === 'lg'
                  ? 'min-h-[42px] rounded-[9px] px-3'
                  : 'min-h-[38px] rounded-[9px] px-4',
              // Four or more equal segments share a phone's width: keep it for the labels.
              fill && segments.length > 3 && 'px-1',
              on ? 'bg-card' : 'hover:bg-card/60',
            )}
            // Numeric flex (basis 0) for equal segments: NativeWind's flex-1 sizes to content on
            // Android.
            style={[
              fill ? { flex: 1 } : null,
              on ? { boxShadow: '0 1px 3px rgba(15, 23, 42, 0.15)' } : null,
            ]}
          >
            <Text
              size="sm"
              weight="semibold"
              color={on ? 'foreground' : 'mutedForeground'}
              numberOfLines={1}
            >
              {s.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
