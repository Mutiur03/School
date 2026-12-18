/**
 * Pieces of the redesigned Year-end promotion page (mockup "Year-end promotion"): pills, the
 * three step cards, exam rows, notes, the result chips, the student table row and phone card,
 * and the confirm dialog's tiles and per-class table.
 */
import { forwardRef, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { AlertTriangle, Check, ChevronDown, Ellipsis, Eye, Info } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import type { ClassMove, ResultChipKey, StepTone } from './model';

export const INK = '#0f172a';
export const MUTED = '#64748b';
export const BLUE = '#1d4ed8';

const PILL: Record<string, { bg: string; fg: string }> = {
  Passed: { bg: '#dcfce7', fg: '#166534' },
  Graduated: { bg: '#dcfce7', fg: '#166534' },
  Failed: { bg: '#fee2e2', fg: '#991b1b' },
  Pending: { bg: '#f1f5f9', fg: '#475569' },
  Held: { bg: '#fef3c7', fg: '#92400e' },
  Done: { bg: '#dcfce7', fg: '#166534' },
  Ready: { bg: '#dbeafe', fg: '#1e40af' },
  Waiting: { bg: '#f1f5f9', fg: '#475569' },
  Manual: { bg: '#ede9fe', fg: '#5b21b6' },
  'Released late': { bg: '#ede9fe', fg: '#5b21b6' },
  'Needs exam': { bg: '#fef3c7', fg: '#92400e' },
};

export function Pill({ text }: { text: string }) {
  const c = PILL[text] ?? PILL.Pending!;
  return (
    <View
      className="h-[22px] shrink-0 justify-center self-center rounded-full px-2"
      style={{ backgroundColor: c.bg }}
    >
      <Text weight="semibold" numberOfLines={1} className="text-xs" style={{ color: c.fg }}>
        {text}
      </Text>
    </View>
  );
}

/** 36px button inside the step cards (40px tall on phones, full width with `full`). */
export function StepButton({
  label,
  icon,
  primary,
  full,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  icon?: LucideIcon;
  primary?: boolean;
  full?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'flex-row items-center justify-center gap-1.5 rounded-[10px] border px-3 active:opacity-80',
        full ? 'min-h-11 w-full' : 'min-h-9',
        primary
          ? 'border-slate-900 bg-slate-900 hover:bg-slate-800'
          : 'border-slate-300 bg-white hover:bg-slate-50',
        disabled && 'opacity-50',
      )}
    >
      {icon ? (
        <Icon icon={icon} size={full ? 18 : 16} rawColor={primary ? '#ffffff' : INK} />
      ) : null}
      <Text
        weight="semibold"
        numberOfLines={1}
        className={cn(full ? 'text-sm' : 'text-[13px]', primary ? 'text-white' : 'text-slate-900')}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Number in a circle: green tick when done, dark when ready, grey otherwise. */
function StepNumber({ n, tone, size }: { n: number; tone: StepTone; size: number }) {
  const done = tone === 'Done';
  const ready = tone === 'Ready';
  return (
    <View
      aria-hidden
      className="shrink-0 items-center justify-center rounded-full"
      style={{
        width: size,
        height: size,
        backgroundColor: done ? '#16a34a' : ready ? INK : '#e2e8f0',
      }}
    >
      {done ? (
        <Icon icon={Check} size={size - 12} rawColor="#ffffff" />
      ) : (
        <Text weight="bold" className={cn('text-[13px]', ready ? 'text-white' : 'text-slate-600')}>
          {n}
        </Text>
      )}
    </View>
  );
}

export function StepCard({
  n,
  title,
  tone,
  line,
  phone,
  grow,
  children,
  buttons,
  testID,
}: {
  n: number;
  title: string;
  tone: StepTone;
  line: string;
  phone?: boolean;
  /** Share the row's width equally with the other cards (laptop). */
  grow?: boolean;
  children?: ReactNode;
  buttons?: ReactNode;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      accessibilityLabel={`Step ${n}: ${title}`}
      className={cn(
        'min-w-0 rounded-[12px] border bg-white',
        phone ? 'gap-2 p-3.5' : 'gap-2.5 p-4',
        tone === 'Ready' ? 'border-[#93c5fd]' : 'border-slate-200',
      )}
      style={grow ? { flex: 1, flexBasis: 0 } : undefined}
    >
      <View className="flex-row items-center gap-2.5">
        <StepNumber n={n} tone={tone} size={phone ? 26 : 28} />
        <Text
          weight="semibold"
          accessibilityRole="header"
          className={cn('min-w-0 flex-1', phone ? 'text-[15px]' : 'text-base leading-[22px]')}
        >
          {title}
        </Text>
        <Pill text={tone} />
      </View>
      <Text tabular className="text-[13px] leading-[18px] text-slate-600">
        {line}
      </Text>
      {children}
      {buttons ? (
        <View className={cn('flex-row flex-wrap gap-2', grow && 'mt-auto')}>{buttons}</View>
      ) : null}
    </View>
  );
}

/** Grey box per year-end exam: name, state line (amber when it needs action), Regenerate. */
export function ExamRow({
  name,
  note,
  warn,
  right,
}: {
  name: string;
  note: string;
  warn?: boolean;
  right?: ReactNode;
}) {
  return (
    <View className="flex-row items-center gap-2.5 rounded-[10px] bg-slate-50 px-2.5 py-2">
      <View className="min-w-0 flex-1">
        <Text weight="semibold" className="text-sm">
          {name}
        </Text>
        <Text tabular className={cn('text-xs', warn ? 'text-[#b45309]' : 'text-slate-500')}>
          {note}
        </Text>
      </View>
      {right}
    </View>
  );
}

export function StepNote({ text }: { text: string }) {
  return <Text className="text-[13px] leading-[18px] text-slate-500">{text}</Text>;
}

/** Blue (info) or amber (warn) note with a warning icon and a bold lead. */
export function NoteLine({
  title,
  text,
  tone = 'info',
  children,
}: {
  title: string;
  text?: string;
  tone?: 'info' | 'warn' | 'error';
  children?: ReactNode;
}) {
  const c =
    tone === 'info'
      ? { bg: '#eff6ff', bd: '#bfdbfe', fg: '#1e3a8a' }
      : tone === 'warn'
        ? { bg: '#fffbeb', bd: '#fde68a', fg: '#92400e' }
        : { bg: '#fef2f2', bd: '#fecaca', fg: '#991b1b' };
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      className="flex-row gap-2.5 rounded-[10px] border px-3 py-2.5"
      style={{ backgroundColor: c.bg, borderColor: c.bd }}
    >
      <Icon icon={tone === 'info' ? Info : AlertTriangle} size={18} rawColor={c.fg} />
      <View className="min-w-0 flex-1 gap-2">
        <Text className="text-[13px] leading-[18px]" style={{ color: c.fg }}>
          <Text weight="bold" className="text-[13px]" style={{ color: c.fg }}>
            {title}
          </Text>
          {text ? ` ${text}` : ''}
        </Text>
        {children}
      </View>
    </View>
  );
}

/** "All 525 · Passed 498 · …" chips; the dark one is on. */
export function ResultChips({
  chips,
  value,
  onChange,
}: {
  chips: { key: ResultChipKey; label: string; count: number }[];
  value: ResultChipKey;
  onChange: (k: ResultChipKey) => void;
}) {
  return (
    <>
      {chips.map((c) => {
        const on = c.key === value;
        return (
          <Pressable
            key={c.key}
            testID={`promotion-chip-${c.key}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(c.key)}
            className={cn(
              'min-h-9 shrink-0 flex-row items-center gap-1.5 rounded-full border px-3',
              on ? 'border-slate-900 bg-slate-900' : 'border-slate-300 bg-white hover:bg-slate-50',
            )}
          >
            <Text
              weight="semibold"
              className={cn('text-[13px]', on ? 'text-white' : 'text-slate-900')}
            >
              {c.label}
            </Text>
            <Text
              tabular
              weight="medium"
              className={cn('text-[13px]', on ? 'text-white' : 'text-slate-900')}
              style={{ opacity: 0.75 }}
            >
              {c.count.toLocaleString('en-US')}
            </Text>
          </Pressable>
        );
      })}
    </>
  );
}

/** The result pill with a chevron: opens the result menu. */
export const ResultButton = forwardRef<
  View,
  { name: string; status: string; disabled?: boolean; onPress: () => void }
>(function ResultButton({ name, status, disabled, onPress }, ref) {
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={`Result of ${name}: ${status}. Change`}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'min-h-[30px] flex-row items-center gap-0.5 rounded-[8px] pr-1 hover:bg-slate-50',
        disabled && 'opacity-50',
      )}
    >
      <Pill text={status} />
      <Icon icon={ChevronDown} size={14} rawColor={MUTED} />
    </Pressable>
  );
});

export interface RowView {
  key: number;
  merit: number;
  name: string;
  /** "Class 7 · A · 1" */
  place: string;
  fails: string;
  over: boolean;
  status: string;
  manual: string | null;
  next: string;
}

/** Column widths of the wide students table (fixed, so header and rows line up). */
export const COL = { merit: 64, place: 170, fails: 72, result: 172, next: 120, actions: 84 };

export function TableHead({ compact }: { compact: boolean }) {
  const H = ({ t, w, right, grow }: { t: string; w?: number; right?: boolean; grow?: boolean }) => (
    <View style={grow ? { flex: 1 } : { width: w }} className="px-3 py-2.5">
      <Text
        weight="semibold"
        className={cn('text-xs uppercase tracking-wide text-slate-500', right && 'text-right')}
      >
        {t}
      </Text>
    </View>
  );
  return (
    <View className="flex-row border-b border-slate-200 bg-slate-50">
      <H t="Merit" w={COL.merit} right />
      <H t="Student" grow />
      {compact ? null : <H t="Class · Section · Roll" w={COL.place} />}
      <H t="Fails" w={COL.fails} />
      <H t="Result" w={COL.result} />
      <H t="Next year" w={COL.next} />
      <View style={{ width: COL.actions }} />
    </View>
  );
}

export function StudentRowWide({
  r,
  compact,
  result,
  onEye,
  more,
}: {
  r: RowView;
  compact: boolean;
  result: ReactNode;
  onEye: () => void;
  more: ReactNode;
}) {
  return (
    <View className="min-h-[46px] flex-row items-center border-b border-slate-100">
      <View style={{ width: COL.merit }} className="px-3">
        <Text
          tabular
          weight="bold"
          className={cn('text-right text-sm', r.merit ? 'text-slate-900' : 'text-slate-400')}
        >
          {r.merit || '—'}
        </Text>
      </View>
      <View style={{ flex: 1 }} className="min-w-0 px-3 py-2">
        <Text weight="semibold" numberOfLines={1} className="text-sm uppercase">
          {r.name || '—'}
        </Text>
        {compact ? (
          <Text tabular numberOfLines={1} className="text-xs text-slate-500">
            {r.place}
          </Text>
        ) : null}
      </View>
      {compact ? null : (
        <View style={{ width: COL.place }} className="px-3">
          <Text tabular numberOfLines={1} className="text-sm">
            {r.place}
          </Text>
        </View>
      )}
      <View style={{ width: COL.fails }} className="px-3">
        <Text tabular className={cn('text-sm', r.over ? 'text-[#b91c1c]' : 'text-slate-900')}>
          {r.fails}
        </Text>
      </View>
      <View style={{ width: COL.result }} className="flex-row items-center gap-1 px-3">
        {result}
        {r.manual ? <Pill text={r.manual} /> : null}
      </View>
      <View style={{ width: COL.next }} className="px-3">
        <Text
          tabular
          weight="semibold"
          numberOfLines={1}
          className="text-sm"
          style={{ color: r.status === 'Passed' ? BLUE : '#475569' }}
        >
          {r.next}
        </Text>
      </View>
      <View style={{ width: COL.actions }} className="flex-row items-center justify-end pr-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Session marksheet of ${r.name}`}
          onPress={onEye}
          className="h-[34px] w-[34px] items-center justify-center rounded-[8px] hover:bg-slate-50"
        >
          <Icon icon={Eye} size={18} rawColor={BLUE} />
        </Pressable>
        {more}
      </View>
    </View>
  );
}

/** ⋯ trigger (row menus and the page's More menu). */
export const MoreButton = forwardRef<
  View,
  { label: string; onPress: () => void; size?: number; boxed?: boolean; testID?: string }
>(function MoreButton({ label, onPress, size = 34, boxed, testID }, ref) {
  return (
    <Pressable
      ref={ref}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className={cn(
        'items-center justify-center hover:bg-slate-50',
        boxed ? 'rounded-[12px] border border-slate-300 bg-white' : 'rounded-[8px]',
      )}
      style={{ width: size, height: size }}
    >
      <Icon icon={Ellipsis} size={boxed ? 20 : 18} rawColor={boxed ? INK : '#475569'} />
    </Pressable>
  );
});

/** Phone student card: merit box, name, class line, result pill and next year. */
export function StudentCard({ r, onPress }: { r: RowView; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${r.name}, ${r.status}. Open`}
      onPress={onPress}
      className="gap-2 rounded-[12px] border border-slate-200 bg-white p-3 active:bg-slate-50"
    >
      <View className="flex-row items-center gap-2.5">
        <View
          aria-hidden
          className="h-9 w-9 items-center justify-center rounded-[10px] bg-slate-100"
        >
          <Text
            tabular
            weight="bold"
            className={cn('text-sm', r.merit ? 'text-slate-900' : 'text-slate-400')}
          >
            {r.merit || '—'}
          </Text>
        </View>
        <View className="min-w-0 flex-1">
          <Text weight="semibold" numberOfLines={1} className="text-sm uppercase">
            {r.name || '—'}
          </Text>
          <Text tabular numberOfLines={1} className="text-xs text-slate-500">
            {`${r.place} · Fails ${r.fails}`}
          </Text>
        </View>
      </View>
      <View className="flex-row items-center gap-1.5">
        <Pill text={r.status} />
        {r.manual ? <Pill text={r.manual} /> : null}
        <View style={{ flex: 1 }} />
        <Text
          tabular
          weight="semibold"
          className="text-[13px]"
          style={{ color: r.status === 'Passed' ? BLUE : '#475569' }}
        >
          {`Next ${r.next}`}
        </Text>
      </View>
    </Pressable>
  );
}

export function Tile({
  label,
  n,
  color,
  phone,
}: {
  label: string;
  n: number;
  color: string;
  phone?: boolean;
}) {
  return (
    <View style={{ flex: 1, flexBasis: 0 }} className="rounded-[12px] bg-slate-50 px-3.5 py-3">
      <Text numberOfLines={1} className="text-[13px] text-slate-500">
        {label}
      </Text>
      <Text
        tabular
        weight="bold"
        className={cn(phone ? 'text-[22px] leading-7' : 'text-[26px] leading-8')}
        style={{ color }}
      >
        {n.toLocaleString('en-US')}
      </Text>
    </View>
  );
}

const W = { up: 96, stay: 72 };

/** Laptop and tablet: one row per class (Class → next, Move up, Into sections, Stay, Left out). */
export function ClassTable({ moves, label }: { moves: ClassMove[]; label: (c: number) => string }) {
  const H = ({ t, w, right, grow }: { t: string; w?: number; right?: boolean; grow?: number }) => (
    <View style={grow ? { flex: grow } : { width: w }} className="px-3 py-2.5">
      <Text
        weight="semibold"
        className={cn('text-xs uppercase tracking-wide text-slate-500', right && 'text-right')}
      >
        {t}
      </Text>
    </View>
  );
  return (
    <View className="overflow-hidden rounded-[12px] border border-slate-200">
      <View className="flex-row border-b border-slate-200 bg-slate-50">
        <H t="Class" grow={1.2} />
        <H t="Move up" w={W.up} right />
        <H t="Into sections" grow={1.6} />
        <H t="Stay" w={W.stay} right />
        <H t="Left out" grow={1.2} />
      </View>
      {moves.map((m) => (
        <View key={m.from} className="min-h-[40px] flex-row items-center border-b border-slate-100">
          <View style={{ flex: 1.2 }} className="px-3 py-2">
            <Text weight="semibold" className="text-sm">
              {label(m.from)} <Text className="text-sm text-slate-400">→</Text> {label(m.to)}
            </Text>
          </View>
          <View style={{ width: W.up }} className="px-3">
            <Text tabular weight="bold" className="text-right text-sm text-[#166534]">
              {m.up}
            </Text>
          </View>
          <View style={{ flex: 1.6 }} className="px-3 py-2">
            <Text tabular className="text-sm text-slate-600">
              {m.sections || '—'}
            </Text>
          </View>
          <View style={{ width: W.stay }} className="px-3">
            <Text tabular weight="semibold" className="text-right text-sm text-[#991b1b]">
              {m.stay}
            </Text>
          </View>
          <View style={{ flex: 1.2 }} className="px-3 py-2">
            <Text tabular className="text-sm text-[#92400e]">
              {[m.leftOut, m.waitRoll ? `${m.waitRoll} wait for a roll` : '']
                .filter(Boolean)
                .join(' · ') || '—'}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Phone: one card per class. */
export function ClassCards({ moves, label }: { moves: ClassMove[]; label: (c: number) => string }) {
  return (
    <View className="gap-2.5">
      {moves.map((m) => (
        <View key={m.from} className="rounded-[12px] border border-slate-200 bg-white p-3">
          <Text weight="semibold" className="text-[15px]">
            {`${label(m.from)} → ${label(m.to)}`}
          </Text>
          <Text tabular className="text-[13px] leading-[19px] text-slate-600">
            <Text weight="bold" className="text-[13px] text-[#166534]">
              {`${m.up} move up`}
            </Text>
            {m.sections ? ` · ${m.sections}` : ''}
          </Text>
          <Text tabular className="text-[13px] text-slate-600">
            <Text weight="bold" className="text-[13px] text-[#991b1b]">
              {`${m.stay} stay`}
            </Text>
            {[m.leftOut, m.waitRoll ? `${m.waitRoll} wait for a roll` : '']
              .filter(Boolean)
              .map((t) => ` · ${t}`)
              .join('')}
          </Text>
        </View>
      ))}
    </View>
  );
}
