/** Phone class picker: a chip that shows the class and day, and the class sheet. */
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { ScrollView } from '@/components/ui/ScrollView';
import { Icon } from '@/components/ui/Icon';
import { ChevronDown } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { classSectionLabel, shortClassLabel } from '@/features/school-classes/model';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useTheme } from '@/theme/ThemeProvider';
import { ClassPickerList, DoneLegend, PickChip, type ClassPickerData } from '../ClassPickerParts';
import { pickerItems } from '../picker';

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

/**
 * The class sheet: today's done count, recent classes on this phone, then every class grouped by
 * band with its sections as chips (done today in green, the open class filled).
 */
export function ClassSheet({
  open,
  onClose,
  level,
  section,
  picker,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  level: number | null;
  section: string | null;
  picker: ClassPickerData;
  onPick: (level: number, section: string) => void;
}) {
  const { classes, sectionsOf } = useSchoolClasses();
  const { shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const current = level !== null && section !== null ? { level, section } : null;
  const items = pickerItems({ classes, sectionsOf, isDone: picker.isDone, current });
  return (
    <AnimatedModal visible={open} variant="sheet" scrimOpacity={0.45} onRequestClose={onClose}>
      <View className="flex-1 justify-end">
        <Pressable accessibilityLabel="Close" className="absolute inset-0" onPress={onClose} />
        <View
          testID="att-class-sheet"
          accessibilityViewIsModal
          className="bg-popover overflow-hidden rounded-t-[20px]"
          style={{
            boxShadow: shadows.popover,
            height: Math.min(724 + insets.bottom, height - insets.top - 24),
          }}
        >
          <View className="border-border gap-3 border-b px-4 pb-3.5 pt-2">
            <View className="h-1 w-10 self-center rounded-full bg-slate-300" />
            <View className="flex-row items-baseline justify-between gap-3">
              <Text size="lg" weight="semibold" accessibilityRole="header">
                Choose a class
              </Text>
              <Text size="sm" tabular className="text-slate-600" testID="att-class-summary">
                {picker.summary}
              </Text>
            </View>
            {picker.recent.length ? (
              <View className="gap-1.5">
                <Text
                  size="xs"
                  weight="semibold"
                  caps
                  color="mutedForeground"
                  className="tracking-wider"
                >
                  Recent on this phone
                </Text>
                <View className="flex-row flex-wrap gap-1.5">
                  {picker.recent.map((r) => {
                    const done = picker.isDone(r.level, r.section);
                    return (
                      <PickChip
                        key={`${r.level}|${r.section}`}
                        testID={`att-recent-${r.level}${r.section}`}
                        label={shortClassLabel(r.level, r.section)}
                        a11y={`${classSectionLabel(r.level, r.section)}, ${done ? 'done today' : 'not yet'}`}
                        done={done}
                        on={current?.level === r.level && current.section === r.section}
                        size="lg"
                        onPress={() => onPick(r.level, r.section)}
                      />
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
          <ScrollView className="flex-1" contentContainerClassName="px-4 pb-2">
            <ClassPickerList items={items} layout="stacked" onPick={onPick} />
          </ScrollView>
          <View
            className="border-border border-t px-4 pt-2.5"
            style={{ paddingBottom: insets.bottom + 18 }}
          >
            <DoneLegend text="Saved for today. Your last class opens by default on this phone." />
          </View>
        </View>
      </View>
    </AnimatedModal>
  );
}
