/**
 * The web TabNav: underlined tabs with an icon (`border-b-2 border-primary` when active). One
 * row that scrolls sideways on narrow screens instead of wrapping.
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { cn } from '@/lib/utils';
import { Icon } from './Icon';
import { ScrollView } from './ScrollView';
import { Slide } from './Slide';
import { slideBox } from './slide-geometry';
import type { LucideIcon } from './icons';
import { Text } from './Text';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  testID,
}: {
  tabs: readonly TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  testID?: string;
}) {
  const [widths, setWidths] = useState<Record<string, number>>({});
  const line = slideBox(
    widths,
    tabs.map((t) => t.id),
    value,
    4, // gap-1
  );
  return (
    <View className="border-border border-b">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        role="tablist"
        contentContainerClassName="gap-1"
      >
        {tabs.map((t) => {
          const on = t.id === value;
          return (
            <Pressable
              key={t.id}
              role="tab"
              aria-selected={on}
              accessibilityState={{ selected: on }}
              onPress={() => onChange(t.id)}
              onLayout={(e) => {
                const { width } = e.nativeEvent.layout;
                setWidths((w) => (w[t.id] === width ? w : { ...w, [t.id]: width }));
              }}
              className={cn(
                'flex-row items-center gap-2 border-b-2 px-3 py-2.5 sm:px-4',
                on && !line ? 'border-primary' : 'border-transparent',
              )}
              testID={testID ? `${testID}-${t.id}` : undefined}
            >
              <Icon icon={t.icon} size={16} color={on ? 'primary' : 'mutedForeground'} />
              <Text
                size="sm"
                weight={on ? 'semibold' : 'medium'}
                color={on ? undefined : 'mutedForeground'}
              >
                {t.label}
              </Text>
            </Pressable>
          );
        })}
        {line ? <Slide {...line} bottom={0} height={2} className="bg-primary" /> : null}
      </ScrollView>
    </View>
  );
}
