/**
 * Pieces shared by the phone and the wide results (mockup "School app results, phone to
 * laptop"): the toast, the status icon tile, the student's stats, note and subject lines, the
 * grade badge and the "exam / whole year" switch.
 */
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { AlertTriangle, Check, Clock, Download, Pencil } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import type { StudentResultView } from './ClassResultsScreen';
import type { NoteView, StatusView, SubjectLineView, Tint } from './view';

/** Status card colours: published (green) or not (grey). */
export const STATUS = {
  on: { bd: '#a4f4cf', bg: '#ecfdf5', tile: '#d0fae5', fg: '#047857' },
  off: { bd: '#e2e8f0', bg: '#f8fafc', tile: '#e2e8f0', fg: '#475569' },
} as const;
export const statusTone = (s: StatusView) => (s.published ? STATUS.on : STATUS.off);

export function StatusTile({ s, size = 36 }: { s: StatusView; size?: number }) {
  const t = statusTone(s);
  return (
    <View
      aria-hidden
      className="items-center justify-center rounded-[10px]"
      style={{ width: size, height: size, backgroundColor: t.tile }}
    >
      <Icon icon={s.published ? Check : Clock} size={18} rawColor={t.fg} />
    </View>
  );
}

/** Dark toast: a green tick, or a blue spinner while something is being made. */
export function ResultToast({
  toast,
  className,
}: {
  toast: { text: string; busy: boolean };
  className?: string;
}) {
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
      {toast.busy ? (
        <ActivityIndicator size="small" color="#93c5fd" />
      ) : (
        <Icon icon={Check} size={20} rawColor="#34d399" />
      )}
      <Text className="flex-1 text-sm leading-[19px] text-white">{toast.text}</Text>
    </View>
  );
}

/** "A+" / "F" / "2 missing" pill. */
export function GradeBadge({
  text,
  tint,
  minWidth,
  className,
}: {
  text: string;
  tint: Tint;
  minWidth?: number;
  className?: string;
}) {
  return (
    <View
      className={cn('items-center rounded-full px-2', className)}
      style={{ backgroundColor: tint.bg, minWidth }}
    >
      <Text weight="semibold" className="text-xs leading-5" style={{ color: tint.fg }}>
        {text}
      </Text>
    </View>
  );
}

/** Grey track with a white pill on the chosen side (student "exam / whole year", wide sort). */
export function Segment<K extends string>({
  items,
  value,
  onChange,
  height = 40,
  className,
  label,
  fit,
}: {
  items: readonly { key: K; label: string }[];
  /** null: none on (the marks table ranked by a subject). */
  value: K | null;
  onChange: (k: K) => void;
  height?: number;
  className?: string;
  label: string;
  /** Size each part to its text instead of sharing the width (the exams year switcher). */
  fit?: boolean;
}) {
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      className={cn('flex-row gap-1 rounded-[12px] bg-slate-100 p-1', className)}
    >
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable
            key={it.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(it.key)}
            className={cn(
              'items-center justify-center rounded-[9px] px-3',
              fit ? 'shrink-0' : 'flex-1',
              on && 'bg-white',
            )}
            style={{
              minHeight: height,
              boxShadow: on ? '0 1px 2px rgba(15, 23, 42, 0.12)' : undefined,
            }}
          >
            <Text
              weight="semibold"
              numberOfLines={1}
              className={cn('text-sm', on ? 'text-slate-900' : 'text-slate-500')}
            >
              {it.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const NOTE = {
  red: { bg: '#fef2f2', bd: '#ffc9c9', fg: '#9f0712' },
  amber: { bg: '#fffbeb', bd: '#fee685', fg: '#7b3306' },
  grey: { bg: '#f8fafc', bd: '#e2e8f0', fg: '#475569' },
} as const;

export function NoteBox({ note, className }: { note: NoteView; className?: string }) {
  const t = NOTE[note.tone];
  return (
    <View
      accessibilityRole="text"
      className={cn('flex-row gap-2 rounded-[12px] border px-3 py-2.5', className)}
      style={{ backgroundColor: t.bg, borderColor: t.bd }}
    >
      <View className="mt-px">
        <Icon icon={note.tone === 'grey' ? Clock : AlertTriangle} size={18} rawColor={t.fg} />
      </View>
      <Text className="flex-1 text-[13px] leading-[18px]" style={{ color: t.fg }}>
        {note.text}
      </Text>
    </View>
  );
}

/** GPA / Grade / Total / Position: four across on phones and tablets, 2×2 in the laptop panel. */
export function StatGrid({ s, columns = 4 }: { s: StudentResultView; columns?: 2 | 4 }) {
  if (!s.stats.length) return null;
  return (
    <View className="flex-row flex-wrap gap-1.5">
      {s.stats.map((x) => (
        <View
          key={x.label}
          className="rounded-[10px] bg-slate-50 p-2"
          style={{ width: columns === 4 ? '23.6%' : '48.6%', flexGrow: 1 }}
        >
          <Text className="text-xs leading-4 text-slate-500">{x.label}</Text>
          <Text
            weight="bold"
            tabular
            numberOfLines={1}
            className="text-[15px] leading-5"
            style={{ color: x.fg }}
          >
            {x.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** One row per subject: name and its line, the mark and the letter grade. */
export function SubjectLines({ lines, compact }: { lines: SubjectLineView[]; compact?: boolean }) {
  return (
    <View>
      {lines.map((m) => (
        <View
          key={m.key}
          className={cn(
            'flex-row items-center gap-2.5 border-b border-slate-100 py-1',
            compact ? 'min-h-[52px]' : 'min-h-14',
          )}
        >
          <View className="min-w-0 flex-1">
            <Text
              weight="semibold"
              numberOfLines={1}
              className={compact ? 'text-sm leading-5' : 'text-[15px] leading-5'}
            >
              {m.name}
            </Text>
            <Text className="text-xs leading-4" style={{ color: m.subFg }}>
              {m.sub}
            </Text>
          </View>
          <Text
            weight="semibold"
            tabular
            className={compact ? 'text-sm' : 'text-[15px]'}
            style={{ color: m.markFg }}
          >
            {m.mark}
          </Text>
          <View
            className="items-center rounded-full px-1.5"
            style={{ minWidth: 34, backgroundColor: m.tint.bg }}
          >
            <Text weight="bold" className="text-xs leading-5" style={{ color: m.tint.fg }}>
              {m.badge}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** The student's whole-year view is loading / failed. */
export function StudentWait({ s }: { s: StudentResultView }) {
  if (s.loading)
    return (
      <View className="items-center py-8">
        <ActivityIndicator color="#64748b" />
      </View>
    );
  if (s.error) return <Text className="py-8 text-center text-sm text-slate-600">{s.error}</Text>;
  return null;
}

export const PRIMARY_ICON = { download: Download, edit: Pencil };

/** "Close" and "Marksheet PDF" / "Enter marks" (52 high on phones, 44 elsewhere). */
export function StudentButtons({
  s,
  onClose,
  height,
  grow,
}: {
  s: StudentResultView;
  onClose: () => void;
  height: number;
  grow: boolean;
}) {
  const p = s.primary;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={onClose}
        className={cn(
          'items-center justify-center rounded-[12px] border border-slate-300 bg-white px-4 active:bg-slate-50',
          grow && 'flex-1',
        )}
        style={{ minHeight: height }}
      >
        <Text weight="semibold" className="text-[15px]">
          Close
        </Text>
      </Pressable>
      {p ? (
        <Pressable
          testID="results-student-primary"
          accessibilityRole="button"
          accessibilityState={{ busy: s.busy }}
          disabled={s.busy}
          onPress={p.onPress}
          className={cn(
            'flex-row items-center justify-center gap-2 rounded-[12px] bg-slate-900 px-4 active:opacity-80',
            grow && 'flex-1',
            s.busy && 'opacity-70',
          )}
          style={{ minHeight: height }}
        >
          {s.busy ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <Icon icon={PRIMARY_ICON[p.icon]} size={18} rawColor="#ffffff" />
          )}
          <Text weight="semibold" className="text-[15px] text-white">
            {p.label}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}
