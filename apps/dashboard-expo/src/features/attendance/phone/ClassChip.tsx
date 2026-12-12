/** Phone class picker: a chip that shows the class and day, and a sheet of class/section tiles. */
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { ChevronDown } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { Sheet } from './Sheet';

export function ClassChip({
  level,
  section,
  dayLabel,
  onPress,
  testID,
}: {
  level: number | null;
  section: string | null;
  dayLabel: string;
  onPress: () => void;
  testID?: string;
}) {
  const { label: classSection } = useSchoolClasses();
  const label =
    level !== null && section !== null ? classSection(level, section) : 'Choose a class';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${label}. Change class`}
      onPress={onPress}
      className="border-control bg-background min-h-12 min-w-0 flex-1 flex-row items-center gap-2 rounded-xl border px-3 py-1.5 active:opacity-70"
    >
      <View className="min-w-0 flex-1">
        <Text size="base" weight="semibold" numberOfLines={1}>
          {label}
        </Text>
        <Text size="xs" color="mutedForeground">
          {dayLabel}
        </Text>
      </View>
      <Icon icon={ChevronDown} size={18} color="mutedForeground" />
    </Pressable>
  );
}

export function ClassSheet({
  open,
  onClose,
  level,
  section,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  level: number | null;
  section: string | null;
  onPick: (level: number, section: string) => void;
}) {
  const { classes, sectionsOf, label } = useSchoolClasses();
  return (
    <Sheet open={open} onClose={onClose} title="Choose a class" testID="att-class-sheet">
      <View className="flex-row flex-wrap gap-2">
        {classes.flatMap((c) =>
          sectionsOf(c).map((s) => {
            const on = c === level && s === section;
            return (
              <Pressable
                key={`${c}${s}`}
                testID={`att-pick-${c}${s}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={label(c, s)}
                onPress={() => onPick(c, s)}
                className={cn(
                  'min-h-14 grow basis-[48%] justify-center rounded-xl px-4 active:opacity-70',
                  on ? 'border-primary bg-muted border-2' : 'border-border bg-card border',
                )}
              >
                <Text size="base" weight="semibold">
                  {label(c, s)}
                </Text>
              </Pressable>
            );
          }),
        )}
      </View>
      <Text size="xs" color="mutedForeground">
        Your last class opens by default on this device.
      </Text>
    </Sheet>
  );
}
