/**
 * Segmented control from the redesign mockups (attendance Today / Month sheet, notices When):
 * a grey track with 3-4px padding and 12px corners; the chosen segment is a white 9px-corner
 * pill with a light shadow, the others muted text. `fill` stretches the segments to equal
 * widths (form fields); otherwise it hugs its labels (page headers). `size`: md is the 38px
 * header control, sm the 36px toolbar one (attendance Class view / Roll call, 10px track), lg the
 * 42px phone one (attendance List / Roll call).
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { cn } from '@/lib/utils';
import { Slide } from './Slide';
import { slideBox } from './slide-geometry';
import { Text } from './Text';

const PILL_SHADOW = '0 1px 3px rgba(15, 23, 42, 0.15)';
/** The track's p-1 and gap-1. */
const GAP = 4;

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
  const [widths, setWidths] = useState<Record<string, number>>({});
  const pill = slideBox(
    widths,
    segments.map((s) => s.value),
    value,
    GAP,
    GAP,
  );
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
      {pill ? (
        <Slide
          {...pill}
          top={GAP}
          bottom={GAP}
          className={cn('bg-card', size === 'sm' ? 'rounded-[8px]' : 'rounded-[9px]')}
          style={{ boxShadow: PILL_SHADOW }}
        />
      ) : null}
      {segments.map((s) => {
        const on = s.value === value;
        // Until the widths are measured the segment paints its own pill.
        const own = on && !pill;
        return (
          <Pressable
            key={s.value}
            testID={s.testID}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, checked: on }}
            onPress={() => onChange(s.value)}
            onLayout={(e) => {
              const { width } = e.nativeEvent.layout;
              setWidths((w) => (w[s.value] === width ? w : { ...w, [s.value]: width }));
            }}
            className={cn(
              'items-center justify-center',
              size === 'sm'
                ? 'min-h-[36px] rounded-[8px] px-3.5'
                : size === 'lg'
                  ? 'min-h-[42px] rounded-[9px] px-3'
                  : 'min-h-[38px] rounded-[9px] px-4',
              // Four or more equal segments share a phone's width: keep it for the labels.
              fill && segments.length > 3 && 'px-1',
              own ? 'bg-card' : !on && 'hover:bg-card/60',
            )}
            // Numeric flex (basis 0) for equal segments: NativeWind's flex-1 sizes to content on
            // Android.
            style={[fill ? { flex: 1 } : null, own ? { boxShadow: PILL_SHADOW } : null]}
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
