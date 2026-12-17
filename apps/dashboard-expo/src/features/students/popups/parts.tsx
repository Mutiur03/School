/**
 * Small pieces shared by the student pop-ups (mockup "Student form and pop-ups"): the field
 * frame with "(optional)", chips that work as radio buttons, the 48px icon tile of the confirm
 * pop-ups, the list of names in "Delete 3 students?" and the red "Fix N fields" banner.
 */
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { AlertCircle } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { FieldError } from '@/components/ui/Field';
import { cn } from '@/lib/utils';

/** Label above (14px semibold, "(optional)" in grey), then the control, then error or hint. */
export function Labeled({
  label,
  optional,
  hint,
  error,
  children,
}: {
  label: string;
  optional?: boolean;
  hint?: string | null;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <View className="min-w-0 gap-1.5">
      <Text weight="semibold" className="text-sm leading-[18px]">
        {label}
        {optional ? <Text className="text-sm font-normal text-slate-500"> (optional)</Text> : null}
      </Text>
      {children}
      {error ? (
        <FieldError message={error} />
      ) : hint ? (
        <Text className="text-[13px] leading-[18px] text-slate-500">{hint}</Text>
      ) : null}
    </View>
  );
}

/** Two columns on wide screens (one on phones); `full` cells take the whole row. */
export function Grid({ children }: { children: ReactNode }) {
  return <View className="flex-row flex-wrap gap-x-4 gap-y-3.5">{children}</View>;
}
export function Cell({ full, children }: { full?: boolean; children: ReactNode }) {
  return (
    <View className={cn('min-w-0 basis-full', !full && 'sm:grow sm:basis-[46%]')}>{children}</View>
  );
}

/** Caps heading over a group of fields: "STUDENT", "CLASS", "PARENTS", "ADDRESS". */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3" accessibilityRole="none">
      <Text
        weight="semibold"
        accessibilityRole="header"
        className="text-xs uppercase leading-4 tracking-wider text-slate-500"
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export interface ChipOption<T extends string | number> {
  value: T;
  label: string;
  /** Small number after the label (4th subject: students in the group). */
  count?: number;
}

/** A row of 40px chips that act as radio buttons; the picked one is dark. */
export function ChoiceChips<T extends string | number>({
  label,
  options,
  value,
  onChange,
  invalid,
  testID,
  fill,
}: {
  label: string;
  options: readonly ChipOption<T>[];
  value: T | null | undefined;
  onChange: (v: T) => void;
  invalid?: boolean;
  testID?: string;
  /** One row that fills the width (chips grow from their text size); scrolls if too wide. */
  fill?: boolean;
}) {
  const chips = options.map((o) => {
    const on = o.value === value;
    return (
      <Pressable
        key={String(o.value)}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        onPress={() => onChange(o.value)}
        testID={testID ? `${testID}-${o.value}` : undefined}
        className={cn(
          'min-h-10 flex-row items-center gap-1.5 rounded-[12px] border active:opacity-80',
          fill ? 'grow justify-center px-2.5' : 'px-3.5',
          on
            ? 'border-slate-900 bg-slate-900'
            : invalid
              ? 'border-destructive bg-white'
              : 'border-slate-300 bg-white',
        )}
      >
        <Text weight="semibold" className={cn('text-sm', on ? 'text-white' : 'text-slate-900')}>
          {o.label}
        </Text>
        {o.count !== undefined ? (
          <Text
            tabular
            className={cn('text-xs font-medium', on ? 'text-white/70' : 'text-slate-500')}
          >
            {o.count.toLocaleString('en-US')}
          </Text>
        ) : null}
      </Pressable>
    );
  });
  // fill: one row that stretches to the width; when the text is too wide (narrow phone, large
  // system font) it scrolls sideways instead of wrapping or cutting a label short.
  return fill ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      testID={testID}
      contentContainerStyle={{ flexGrow: 1, gap: 6 }}
    >
      {chips}
    </ScrollView>
  ) : (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className="flex-row flex-wrap gap-1.5"
      testID={testID}
    >
      {chips}
    </View>
  );
}

const TONE = {
  red: { bg: 'bg-red-50', fg: '#c10007' },
  slate: { bg: 'bg-slate-100', fg: '#0f172a' },
  green: { bg: 'bg-emerald-50', fg: '#007a55' },
  amber: { bg: 'bg-amber-50', fg: '#bb4d00' },
} as const;

/** The 48px rounded tile beside a confirm pop-up's title. */
export function IconTile({ icon, tone }: { icon: LucideIcon; tone: keyof typeof TONE }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn('h-12 w-12 items-center justify-center rounded-[14px]', TONE[tone].bg)}
    >
      <Icon icon={icon} size={22} rawColor={TONE[tone].fg} />
    </View>
  );
}

export interface NameLine {
  id: number;
  name: string;
  /** "7B · Roll 3". */
  place: string;
}

/** Up to five names with their place, then "and 12 more". */
export function NamesList({ names, total }: { names: readonly NameLine[]; total: number }) {
  const shown = names.slice(0, 5);
  const more = total - shown.length;
  return (
    <View className="overflow-hidden rounded-[14px] border border-slate-200">
      {shown.map((s, i) => (
        <View
          key={s.id}
          className={cn(
            'min-h-[52px] flex-row items-center gap-3 px-3.5 py-1.5',
            i > 0 && 'border-t border-slate-100',
          )}
        >
          <View className="h-[38px] w-8 items-center justify-center rounded-[8px] bg-slate-100">
            <Text weight="semibold" className="text-[13px] text-slate-600">
              {s.name.trim().charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text weight="medium" numberOfLines={1} className="min-w-0 flex-1 text-[15px]">
            {s.name}
          </Text>
          <Text tabular className="text-[13px] text-slate-500">
            {s.place}
          </Text>
        </View>
      ))}
      {more > 0 ? (
        <View className="justify-center border-t border-slate-100 bg-slate-50 px-3.5 py-2.5">
          <Text className="text-[13px] text-slate-500">
            and {more.toLocaleString('en-US')} more
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** "Fix 2 fields to add the student. They’re marked in red." */
export function ErrorBanner({ text }: { text: string }) {
  return (
    <View
      accessibilityRole="alert"
      className="flex-row items-start gap-2.5 rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-3"
    >
      <View className="pt-0.5">
        <Icon icon={AlertCircle} size={18} rawColor="#c10007" />
      </View>
      <Text className="flex-1 text-sm leading-5 text-red-800">{text}</Text>
    </View>
  );
}
