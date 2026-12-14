/**
 * One student on the phone attendance lists: the whole row is the tap target (60px), with the
 * roll in a status-coloured circle and a status pill on the right.
 */
import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import type { AttendanceStudent } from '@/lib/api';

export type RowTone = 'present' | 'here' | 'absent' | 'ran' | 'none';

const TONE: Record<
  RowTone,
  { circle: string; circleText: string; pill: string; pillText: string; label: string }
> = {
  present: {
    circle: 'bg-emerald-100',
    circleText: 'text-emerald-800',
    pill: 'border-emerald-200 bg-emerald-100',
    pillText: 'text-emerald-800',
    label: 'Present',
  },
  here: {
    circle: 'bg-emerald-100',
    circleText: 'text-emerald-800',
    pill: 'border-emerald-200 bg-emerald-100',
    pillText: 'text-emerald-800',
    label: 'Here',
  },
  absent: {
    circle: 'bg-red-100',
    circleText: 'text-red-700',
    pill: 'border-red-200 bg-red-100',
    pillText: 'text-red-700',
    label: 'Absent',
  },
  ran: {
    circle: 'bg-amber-100',
    circleText: 'text-amber-800',
    pill: 'border-amber-200 bg-amber-100',
    pillText: 'text-amber-800',
    label: 'Ran away',
  },
  none: {
    circle: 'bg-muted',
    circleText: 'text-slate-600',
    pill: 'border-slate-300 bg-background',
    pillText: 'text-slate-600',
    label: 'Not marked',
  },
};

export function PhoneRow({
  student,
  tone,
  note,
  changed,
  locked,
  hint,
  onPress,
  testID,
}: {
  student: AttendanceStudent;
  tone: RowTone;
  /** Small line under the name (e.g. "Changed from absent, not saved"). */
  note?: string;
  changed?: boolean;
  locked?: boolean;
  /** Screen reader hint for what a tap does. */
  hint?: string;
  onPress: () => void;
  testID?: string;
}) {
  const t = TONE[tone];
  const inactive = !student.available;
  const disabled = inactive || !!locked;
  const label = inactive ? 'Inactive' : t.label;
  const sub = inactive ? 'No longer active' : note;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`Roll ${student.roll}, ${student.name}, ${label}`}
      accessibilityHint={disabled ? undefined : hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'border-border min-h-[60px] flex-row items-center gap-3 border-b px-4 py-2 active:opacity-70',
        changed ? 'bg-amber-50' : 'bg-card',
        disabled && 'opacity-55',
      )}
    >
      <View className={cn('h-[38px] w-[38px] items-center justify-center rounded-full', t.circle)}>
        <Text size="sm" weight="semibold" tabular className={t.circleText}>
          {student.roll}
        </Text>
      </View>
      <View className="min-w-0 flex-1">
        <Text weight="medium" numberOfLines={1} className="text-[15px] leading-5">
          {student.name}
        </Text>
        {sub ? (
          <Text size="xs" className={changed ? 'text-amber-700' : 'text-slate-500'}>
            {sub}
          </Text>
        ) : null}
      </View>
      <View
        className={cn(
          'min-w-[84px] items-center rounded-full border px-2.5 py-1.5',
          inactive ? 'border-border bg-background' : t.pill,
        )}
      >
        <Text size="xs" weight="semibold" className={inactive ? 'text-slate-500' : t.pillText}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
