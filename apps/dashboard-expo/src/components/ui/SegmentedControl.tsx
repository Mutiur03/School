/**
 * Segmented control from the redesign mockups (attendance Today / Month sheet, notices When):
 * a grey track with 3-4px padding and 12px corners; the chosen segment is a white 9px-corner
 * pill with a light shadow, the others muted text. `fill` stretches the segments to equal
 * widths (form fields); otherwise it hugs its labels (page headers).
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
  accessibilityLabel,
  className,
}: {
  segments: readonly Segment<T>[];
  value: T;
  onChange: (next: T) => void;
  fill?: boolean;
  accessibilityLabel?: string;
  className?: string;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      className={cn(
        'bg-muted flex-row gap-1 rounded-[12px] p-1',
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
              'min-h-[38px] items-center justify-center rounded-[9px] px-4',
              fill && 'flex-1',
              on ? 'bg-card' : 'hover:bg-card/60',
            )}
            style={on ? { boxShadow: '0 1px 3px rgba(15, 23, 42, 0.15)' } : undefined}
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
