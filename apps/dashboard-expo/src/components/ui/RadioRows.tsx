/**
 * Stacked radio rows from the redesign mockups (notices "Who sees it"): full-width rows at least
 * 56px tall with 10px corners, a 20px ring with a 10px dot on the left, then a 15px label and a
 * 13px hint. The chosen row gets a dark 1.5px border and a faint fill.
 */
import { Pressable, View } from 'react-native';
import { cn } from '@/lib/utils';
import { Text } from './Text';

export interface RadioOption<T extends string> {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
  testID?: string;
}

export function RadioRows<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  className,
}: {
  options: readonly RadioOption<T>[];
  value: T;
  onChange: (next: T) => void;
  accessibilityLabel?: string;
  className?: string;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      className={cn('gap-2', className)}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={o.testID}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled: !!o.disabled }}
            disabled={o.disabled}
            onPress={() => onChange(o.value)}
            className={cn(
              'min-h-14 w-full flex-row items-center gap-3 rounded-[10px] px-3 py-2',
              on ? 'border-primary bg-muted/50 border-[1.5px]' : 'border-border bg-card border',
              o.disabled && 'opacity-50',
            )}
          >
            <View
              className={cn(
                'h-5 w-5 shrink-0 items-center justify-center rounded-full border-2',
                on ? 'border-primary' : 'border-control',
              )}
            >
              {on ? <View className="bg-primary h-2.5 w-2.5 rounded-full" /> : null}
            </View>
            <View className="min-w-0 flex-1">
              <Text weight="medium" className="text-[15px] leading-5">
                {o.label}
              </Text>
              {o.description ? (
                <Text color="mutedForeground" className="text-[13px] leading-[17px]">
                  {o.description}
                </Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
