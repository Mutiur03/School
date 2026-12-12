/** Every class and section as one row of buttons (tablets and laptops), in place of two dropdowns. */
import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { shortClassLabel } from '@/features/school-classes/model';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';

export function ClassPills({
  level,
  section,
  onPick,
}: {
  level: number | null;
  section: string | null;
  onPick: (level: number, section: string) => void;
}) {
  const { classes, sectionsOf, label } = useSchoolClasses();
  return (
    <View
      testID="att-class-pills"
      accessibilityRole="radiogroup"
      accessibilityLabel="Class"
      className="flex-row flex-wrap gap-2"
    >
      {classes.flatMap((c) =>
        sectionsOf(c).map((s) => {
          const on = c === level && s === section;
          return (
            <Pressable
              key={`${c}${s}`}
              testID={`att-pick-${c}${s}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={label(c, s)}
              onPress={() => onPick(c, s)}
              className={cn(
                'h-10 min-w-14 items-center justify-center rounded-lg border px-3.5 active:opacity-70',
                on ? 'border-foreground bg-foreground' : 'border-border bg-card',
              )}
            >
              <Text size="sm" weight="semibold" className={on ? 'text-background' : undefined}>
                {shortClassLabel(c, s)}
              </Text>
            </Pressable>
          );
        }),
      )}
    </View>
  );
}
