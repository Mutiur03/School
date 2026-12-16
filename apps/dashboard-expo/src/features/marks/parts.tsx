/**
 * Small pieces shared by the phone and the wide marks entry (mockup "School app marks entry,
 * phone to laptop"): the mark box, the picker button, the filter chip, progress bars, the
 * dark toast, the empty / error message and the loading rows.
 */
import { forwardRef, type ReactNode } from 'react';
import { ActivityIndicator, Keyboard, Pressable, View, type TextInput } from 'react-native';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { AlertTriangle, Check, ChevronDown, Search, XIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { fontFamilies } from '@/theme/tokens';
import type { ChipView, ProgressTone, RowTone } from './view';

export const INK = '#0f172a';
export const MUTED = '#64748b';
const SEMIBOLD = fontFamilies.semibold;
export const RED = '#c10007';
export const BLUE = '#1d4ed8';

export const BAR_FG: Record<ProgressTone, string> = {
  progress: '#2563eb',
  done: '#059669',
  limits: '#f59e0b',
};
export const PROG_FG: Record<ProgressTone, string> = {
  progress: '#475569',
  done: '#047857',
  limits: '#973c00',
};
export const ROW_BG: Record<RowTone, string> = {
  over: '#fff7f7',
  changed: '#eff6ff',
  empty: '#ffffff',
  saved: '#ffffff',
};
export const LINE_FG: Record<RowTone, string> = {
  over: RED,
  changed: BLUE,
  empty: MUTED,
  saved: MUTED,
};

/** Thin progress bar (subject bar, subject lists). */
export function ProgressBar({
  ratio,
  tone,
  width,
  height = 4,
}: {
  ratio: number;
  tone: ProgressTone;
  width: number;
  height?: number;
}) {
  return (
    <View
      aria-hidden
      className="overflow-hidden rounded-full bg-slate-200"
      style={{ width, height }}
    >
      <View
        style={{
          height,
          width: `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`,
          backgroundColor: BAR_FG[tone],
        }}
      />
    </View>
  );
}

/** "Exam / Half Yearly ⌄": the pickers above the list (phone: half width each; wide: 210px). */
export const PickerButton = forwardRef<
  View,
  {
    label: string;
    value: string;
    onPress: () => void;
    disabled?: boolean;
    className?: string;
    testID?: string;
  }
>(function PickerButton({ label, value, onPress, disabled, className, testID }, ref) {
  return (
    <Pressable
      ref={ref}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}. Change`}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'min-h-[52px] flex-row items-center gap-2 rounded-[12px] border border-slate-300 bg-white pl-3 pr-2.5 active:bg-slate-50',
        disabled && 'opacity-60',
        className,
      )}
    >
      <View className="min-w-0 flex-1">
        <Text className="text-xs leading-4 text-slate-500">{label}</Text>
        <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-5">
          {value}
        </Text>
      </View>
      <Icon icon={ChevronDown} size={16} rawColor={MUTED} />
    </Pressable>
  );
});

/** "All 42" / "Over the limit 2" (red). */
export function FilterChip({
  chip,
  on,
  onPress,
}: {
  chip: ChipView;
  on: boolean;
  onPress: () => void;
}) {
  const red = !!chip.danger;
  const border = on ? (red ? RED : INK) : red ? '#ffa2a2' : '#cbd5e1';
  const bg = on ? (red ? RED : INK) : '#ffffff';
  const fg = on ? '#ffffff' : red ? RED : INK;
  return (
    <Pressable
      testID={`marks-chip-${chip.key}`}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className="min-h-10 shrink-0 flex-row items-center gap-1.5 rounded-[12px] border px-3.5"
      style={{ borderColor: border, backgroundColor: bg }}
    >
      <Text weight="semibold" className="text-sm" style={{ color: fg }}>
        {chip.label}
      </Text>
      <Text weight="medium" className="text-xs" style={{ color: fg, opacity: 0.8 }}>
        {chip.count.toLocaleString('en-US')}
      </Text>
    </Pressable>
  );
}

/** One mark box: digits only, red when over its limit. */
export const MarkBox = forwardRef<
  TextInput,
  {
    value: string;
    max: number;
    over: boolean;
    placeholder: string;
    label: string;
    width?: number;
    height?: number;
    fontSize?: number;
    disabled?: boolean;
    onChange: (text: string) => void;
    onSubmit: () => void;
    onKeyStep?: (step: 1 | -1) => void;
    testID?: string;
  }
>(function MarkBox(
  {
    value,
    over,
    placeholder,
    label,
    width,
    height = 44,
    fontSize = 17,
    disabled,
    onChange,
    onSubmit,
    onKeyStep,
    testID,
  },
  ref,
) {
  return (
    <Input
      ref={ref}
      testID={testID}
      chain={false}
      stateIcon={false}
      invalid={over}
      accessibilityLabel={label}
      accessibilityHint={over ? 'Over the limit' : undefined}
      value={value}
      editable={!disabled}
      placeholder={placeholder}
      inputMode="numeric"
      keyboardType="number-pad"
      returnKeyType="next"
      submitBehavior="submit"
      autoComplete="off"
      autoCorrect={false}
      selectTextOnFocus
      maxLength={3}
      onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, 3))}
      onSubmitEditing={onSubmit}
      onKeyPress={(e) => {
        const key = e.nativeEvent.key;
        const step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
        if (!step || !onKeyStep) return;
        (e as unknown as { preventDefault?: () => void }).preventDefault?.();
        onKeyStep(step);
      }}
      className={cn('text-center', !width && 'w-full')}
      style={{
        width,
        height,
        fontSize,
        fontFamily: SEMIBOLD,
        fontVariant: ['tabular-nums'],
        paddingHorizontal: 0,
        paddingVertical: 0,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: over ? RED : value === '' ? '#cbd5e1' : '#94a3b8',
        backgroundColor: over ? '#fef2f2' : '#ffffff',
        color: over ? RED : INK,
      }}
    />
  );
});

/** Search by name or roll: the Input primitive with a search icon (phone: grey fill, 44). */
export function MarksSearch({
  value,
  onChange,
  filled,
  height,
}: {
  value: string;
  onChange: (v: string) => void;
  filled?: boolean;
  height: number;
}) {
  return (
    <Input
      testID="marks-search"
      kind="search"
      chain={false}
      value={value}
      onChangeText={onChange}
      placeholder="Name or roll"
      accessibilityLabel="Search students"
      returnKeyType="search"
      onSubmitEditing={() => Keyboard.dismiss()}
      autoCorrect={false}
      containerClassName="min-w-0 flex-1"
      style={{
        height,
        borderRadius: 12,
        fontSize: filled ? 15 : 14,
        color: INK,
        borderWidth: filled ? 0 : 1,
        borderColor: '#e2e8f0',
        backgroundColor: filled ? '#f1f5f9' : '#ffffff',
      }}
      leading={<Icon icon={Search} size={18} rawColor={MUTED} />}
      trailing={
        value ? (
          <Pressable
            testID="marks-search-clear"
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={() => onChange('')}
            hitSlop={4}
            className="h-9 w-9 items-center justify-center rounded-[10px] active:opacity-60"
          >
            <Icon icon={XIcon} size={16} rawColor={MUTED} />
          </Pressable>
        ) : undefined
      }
    />
  );
}

/** The dark toast with a green tick. */
export function DarkToast({ text, className }: { text: string; className?: string }) {
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className={cn(
        'flex-row items-center gap-2.5 rounded-[12px] bg-slate-900 px-3.5 py-3',
        className,
      )}
      style={{ boxShadow: '0 10px 24px -8px rgba(15, 23, 42, 0.5)' }}
    >
      <Icon icon={Check} size={18} rawColor="#34d399" />
      <Text className="flex-1 text-sm leading-5 text-white">{text}</Text>
    </View>
  );
}

export interface MessageView {
  icon: LucideIcon;
  tone: 'grey' | 'red' | 'amber';
  title: string;
  text: string;
  button?: { label: string; onPress: () => void; testID?: string };
}

const TILE: Record<MessageView['tone'], { bg: string; fg: string }> = {
  grey: { bg: '#f1f5f9', fg: '#475569' },
  red: { bg: '#fef2f2', fg: RED },
  amber: { bg: '#fffbeb', fg: '#973c00' },
};

/** Empty, error and "can't enter yet" states: icon tile, title, one sentence, one button. */
export function StateMessage({ msg, testID }: { msg: MessageView; testID?: string }) {
  const t = TILE[msg.tone];
  return (
    <View testID={testID} className="flex-1 items-center justify-center gap-2.5 px-7 py-6">
      <View
        aria-hidden
        className="h-14 w-14 items-center justify-center rounded-[16px]"
        style={{ backgroundColor: t.bg }}
      >
        <Icon icon={msg.icon} size={26} rawColor={t.fg} />
      </View>
      <Text weight="semibold" accessibilityRole="header" className="text-center text-lg leading-6">
        {msg.title}
      </Text>
      <Text className="max-w-[420px] text-center text-[15px] leading-[21px] text-slate-600">
        {msg.text}
      </Text>
      {msg.button ? (
        <Pressable
          testID={msg.button.testID}
          accessibilityRole="button"
          onPress={msg.button.onPress}
          className="mt-2 min-h-12 items-center justify-center rounded-[12px] bg-slate-900 px-5 active:opacity-80"
        >
          <Text weight="semibold" className="text-[15px] text-white">
            {msg.button.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Grey loading rows (name and two boxes). */
export function LoadingRows({ wide }: { wide?: boolean }) {
  const widths = ['62%', '48%', '70%', '55%', '66%', '44%', '58%', '50%'] as const;
  return (
    <View aria-busy accessibilityLabel="Loading marks" className="gap-2.5 px-3 py-3.5">
      {wide ? null : (
        <>
          <View className="h-11 rounded-[12px] bg-slate-100" />
          <View className="flex-row gap-1.5">
            <View className="h-10 w-[70px] rounded-[12px] bg-slate-100" />
            <View className="h-10 w-[110px] rounded-[12px] bg-slate-100" />
          </View>
        </>
      )}
      {widths.map((w, i) => (
        <View key={i} className="h-14 flex-row items-center gap-2 border-b border-slate-100">
          <View className="h-3.5 w-6 rounded-[6px] bg-slate-100" />
          <View className="flex-1 gap-1.5">
            <View className="h-3.5 rounded-[6px] bg-slate-200" style={{ width: w }} />
            <View className="h-2.5 w-[70px] rounded-[6px] bg-slate-100" />
          </View>
          <View className="h-11 w-[54px] rounded-[10px] bg-slate-100" />
          <View className="h-11 w-[54px] rounded-[10px] bg-slate-100" />
        </View>
      ))}
    </View>
  );
}

/** Spinner for the Save buttons. */
export const Spinner = ({ color = '#ffffff' }: { color?: string }) => (
  <ActivityIndicator size="small" color={color} />
);

/** Amber "results are already out" note. */
export function PublishedNote({ text, className }: { text: string; className?: string }) {
  return (
    <View
      accessibilityRole="text"
      className={cn(
        'flex-row gap-2.5 rounded-[12px] border border-[#fee685] bg-[#fffbeb] px-3 py-2.5',
        className,
      )}
    >
      <WarnIcon color="#7b3306" />
      <Text className="flex-1 text-[13px] leading-[18px] text-[#7b3306]">{text}</Text>
    </View>
  );
}

export function WarnIcon({ color, size = 18 }: { color: string; size?: number }) {
  return (
    <View className="mt-px">
      <Icon icon={AlertTriangle} size={size} rawColor={color} />
    </View>
  );
}

/** Row of a picker sheet / popover: label + note on the left, things on the right. */
export function SheetRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <View
      className={cn(
        'min-h-[60px] flex-row items-center gap-2.5 border-b border-slate-100',
        className,
      )}
    >
      {children}
    </View>
  );
}
