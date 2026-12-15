/**
 * Pieces of the class picker shared by the phone sheet and the tablet / laptop panel: a class or
 * section chip (done today, chosen or neither), the grouped list of classes and the legend.
 */
import { Pressable, View } from 'react-native';
import { Check } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import type { PickerItem } from './picker';

/** What the picker needs from the screen: recent classes on this device and today's done marks. */
export interface ClassPickerData {
  recent: readonly { level: number; section: string }[];
  isDone: (level: number, section: string) => boolean;
  /** "7 of 30 done today". */
  summary: string;
}

export function PickChip({
  label,
  a11y,
  done,
  on,
  size,
  onPress,
  testID,
  narrow = false,
}: {
  label: string;
  a11y: string;
  done: boolean;
  on: boolean;
  /** lg: 44px on phones; md: 40px on tablets and laptops. */
  size: 'lg' | 'md';
  onPress: () => void;
  testID?: string;
  /** Section chips on the phone are a little narrower than the recent chips (52px, not 56px). */
  narrow?: boolean;
}) {
  const fg = on ? 'text-white' : done ? 'text-emerald-800' : 'text-slate-900';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={a11y}
      onPress={onPress}
      className={cn(
        'flex-row items-center justify-center gap-1.5 active:opacity-70',
        size === 'lg'
          ? cn('min-h-11 rounded-xl px-3.5', narrow ? 'min-w-[52px]' : 'min-w-14')
          : 'min-h-10 min-w-12 rounded-[10px] px-3 hover:opacity-90',
        on
          ? 'border-2 border-slate-900 bg-slate-900'
          : done
            ? 'border border-emerald-200 bg-emerald-50'
            : 'border border-slate-300 bg-white',
      )}
    >
      {done ? (
        <Check size={size === 'lg' ? 14 : 13} strokeWidth={3} color={on ? '#ffffff' : '#006045'} />
      ) : null}
      <Text
        size={size === 'lg' ? 'base' : 'sm'}
        weight="semibold"
        className={cn(fg, size === 'lg' && 'text-[15px]')}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function BandLabel({ label, wide }: { label: string; wide: boolean }) {
  return (
    <Text
      size="xs"
      weight="semibold"
      caps
      color="mutedForeground"
      accessibilityRole="header"
      className={cn('tracking-wider', wide ? 'pb-0.5 pt-3.5' : 'pb-1 pt-4')}
    >
      {label}
    </Text>
  );
}

/** Band headers, then one row per class: its name and progress, and its sections as chips. */
export function ClassPickerList({
  items,
  layout,
  onPick,
}: {
  items: readonly PickerItem[];
  /** stacked: name over chips (phone); columns: 132px name column beside chips (wide). */
  layout: 'stacked' | 'columns';
  onPick: (level: number, section: string) => void;
}) {
  return (
    <View>
      {items.map((it) =>
        it.kind === 'band' ? (
          <BandLabel key={it.id} label={it.label} wide={layout === 'columns'} />
        ) : (
          <View
            key={it.level}
            accessibilityLabel={it.name}
            className={cn(
              'border-b border-slate-100',
              layout === 'stacked' ? 'gap-2 pb-3 pt-2.5' : 'flex-row items-start gap-3 py-2',
            )}
          >
            <View
              className={
                layout === 'stacked'
                  ? 'flex-row items-baseline justify-between gap-3'
                  : 'w-[132px] shrink-0 pt-0.5'
              }
            >
              <Text size="base" weight="semibold" className="text-[15px] leading-5">
                {it.name}
              </Text>
              <Text
                size="xs"
                weight="medium"
                className={it.allDone ? 'text-emerald-700' : 'text-slate-500'}
              >
                {it.progress}
              </Text>
            </View>
            <View
              className={cn('flex-row flex-wrap gap-1.5', layout === 'columns' && 'min-w-0 flex-1')}
            >
              {it.sections.map((s) => (
                <PickChip
                  key={s.section || '-'}
                  testID={`att-pick-${it.level}${s.section}`}
                  label={s.label}
                  a11y={s.a11y}
                  done={s.done}
                  on={s.on}
                  size={layout === 'stacked' ? 'lg' : 'md'}
                  narrow={layout === 'stacked'}
                  onPress={() => onPick(it.level, s.section)}
                />
              ))}
            </View>
          </View>
        ),
      )}
    </View>
  );
}

/** Green check box and what it means. */
export function DoneLegend({ text, trailing }: { text: string; trailing?: string }) {
  return (
    <View className="flex-row items-center gap-2">
      <View className="h-5 w-5 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50">
        <Check size={12} strokeWidth={3} color="#006045" />
      </View>
      <Text size="xs" color="mutedForeground" className="min-w-0 flex-1">
        {text}
      </Text>
      {trailing ? (
        <Text size="xs" color="mutedForeground">
          {trailing}
        </Text>
      ) : null}
    </View>
  );
}
