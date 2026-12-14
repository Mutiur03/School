/**
 * Class picker on tablets and laptops: a class button, recent classes on this device and today's
 * done count in one row. The button opens a panel with a search box and every class grouped by
 * band. On a laptop C opens it and Esc closes it.
 */
import { useRef, useState } from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Icon } from '@/components/ui/Icon';
import { ChevronDown, Search } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { classSectionLabel, shortClassLabel } from '@/features/school-classes/model';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useTheme } from '@/theme/ThemeProvider';
import { ClassPickerList, DoneLegend, PickChip, type ClassPickerData } from '../ClassPickerParts';
import { pickerItems } from '../picker';
import { useWebKeys } from './useWebKeys';

const POP_MAX_W = 640;
const POP_MAX_H = 720;
const GAP = 8;

export function ClassPicker({
  level,
  section,
  picker,
  onPick,
  laptop,
}: {
  level: number | null;
  section: string | null;
  picker: ClassPickerData;
  onPick: (level: number, section: string) => void;
  /** Shows the C and Esc key hints and turns the C key on (web, laptop width). */
  laptop: boolean;
}) {
  const { classes, sectionsOf, label } = useSchoolClasses();
  const { shadows } = useTheme();
  const win = useWindowDimensions();
  const button = useRef<View>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [query, setQuery] = useState('');
  const open = anchor !== null;
  const current = level !== null && section !== null ? { level, section } : null;

  const show = () => {
    const node = button.current;
    if (!node) return;
    node.measureInWindow((x, y, _w, h) => setAnchor({ x, y: y + h + GAP }));
  };
  const close = () => {
    setAnchor(null);
    setQuery('');
  };
  const pick = (l: number, s: string) => {
    close();
    onPick(l, s);
  };
  useWebKeys(laptop && !open, (k) => {
    if (k.ctrl || (k.key !== 'c' && k.key !== 'C')) return false;
    show();
    return true;
  });

  const items = open
    ? pickerItems({ classes, sectionsOf, isDone: picker.isDone, current, query })
    : [];
  const left = anchor?.x ?? 0;
  const top = anchor?.y ?? 0;
  const width = Math.min(POP_MAX_W, win.width - left - 24);
  const maxHeight = Math.min(POP_MAX_H, win.height - top - 24);

  return (
    <View testID="att-class-picker" className="flex-row flex-wrap items-center gap-x-2.5 gap-y-2">
      <Pressable
        ref={button}
        testID="att-class-button"
        accessibilityRole="button"
        accessibilityLabel={`${current ? label(current.level, current.section) : 'No class chosen'}. Change class`}
        accessibilityState={{ expanded: open }}
        onPress={() => (open ? close() : show())}
        className="min-h-11 flex-row items-center gap-2.5 rounded-xl border border-slate-300 bg-white pl-3.5 pr-3 hover:bg-slate-50 active:opacity-70"
      >
        <Text size="base" weight="semibold" className="text-[15px]">
          {current ? label(current.level, current.section) : 'Choose a class'}
        </Text>
        <Icon icon={ChevronDown} size={16} color="mutedForeground" />
        {laptop ? (
          <View className="rounded-md border border-slate-200 px-1.5 py-px">
            <Text size="xs" weight="semibold" color="mutedForeground">
              C
            </Text>
          </View>
        ) : null}
      </Pressable>
      {picker.recent.length ? (
        <>
          <Text
            size="xs"
            weight="semibold"
            caps
            color="mutedForeground"
            className="pl-1 tracking-wider"
          >
            Recent
          </Text>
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
                size="md"
                onPress={() => onPick(r.level, r.section)}
              />
            );
          })}
        </>
      ) : null}
      <Text size="sm" tabular className="ml-auto text-slate-600" testID="att-class-summary">
        {picker.summary}
      </Text>

      <AnimatedModal visible={open} variant="popover" scrimOpacity={0.08} onRequestClose={close}>
        <Pressable
          accessibilityLabel="Close class list"
          className="absolute inset-0"
          onPress={close}
        />
        <View
          testID="att-class-panel"
          accessibilityViewIsModal
          accessibilityLabel="Choose a class"
          className="absolute overflow-hidden rounded-2xl border border-slate-200 bg-white"
          style={{ top, left, width, maxHeight, boxShadow: shadows.popover }}
        >
          <View className="border-border gap-2.5 border-b px-4 pb-3 pt-3.5">
            <View className="flex-row items-baseline justify-between gap-3">
              <Text
                size="lg"
                weight="semibold"
                accessibilityRole="header"
                className="text-[17px] leading-[22px]"
              >
                Choose a class
              </Text>
              <Text size="sm" tabular className="text-slate-600">
                {picker.summary}
              </Text>
            </View>
            <Input
              kind="search"
              value={query}
              onChangeText={setQuery}
              placeholder="Find a class or section, like 9 Science"
              accessibilityLabel="Find a class or section"
              testID="att-class-search"
              autoFocus={Platform.OS === 'web'}
              returnKeyType="search"
              leading={<Icon icon={Search} size={16} color="mutedForeground" />}
            />
          </View>
          <ScrollView
            className="shrink"
            contentContainerClassName="px-4 pb-2"
            keyboardShouldPersistTaps="handled"
          >
            <ClassPickerList items={items} layout="columns" onPick={pick} />
            {items.length === 0 ? (
              <Text size="sm" className="py-6 text-center text-slate-600">
                No class or section matches “{query.trim()}”.
              </Text>
            ) : null}
          </ScrollView>
          <View className="border-border border-t px-4 py-2.5">
            <DoneLegend
              text="Saved for today"
              trailing={laptop && Platform.OS === 'web' ? 'Esc closes' : undefined}
            />
          </View>
        </View>
      </AnimatedModal>
    </View>
  );
}
