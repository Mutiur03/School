/**
 * One student on the tablet / laptop attendance grid: a card whose name area switches the
 * student (like a phone row), plus explicit Present (✓) and Absent (✕) buttons. Ran-away and
 * inactive students show a pill instead of the buttons.
 */
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Check, XIcon } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import type { AttendanceStudent } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { RowTone } from '../phone/PhoneRow';

const CIRCLE: Record<RowTone, { box: string; text: string; word: string }> = {
  present: { box: 'bg-emerald-100', text: 'text-emerald-800', word: 'Present' },
  here: { box: 'bg-emerald-100', text: 'text-emerald-800', word: 'Here' },
  absent: { box: 'bg-red-100', text: 'text-red-700', word: 'Absent' },
  ran: { box: 'bg-amber-100', text: 'text-amber-800', word: 'Ran away' },
  none: { box: 'bg-muted', text: 'text-slate-600', word: 'Not marked' },
};

export function StudentCard({
  student,
  tone,
  note,
  changed,
  focused,
  onToggle,
  onMark,
  testID,
}: {
  student: AttendanceStudent;
  tone: RowTone;
  note?: string;
  changed?: boolean;
  /** Keyboard focus on laptops (arrow keys move it). */
  focused?: boolean;
  onToggle: () => void;
  onMark: (status: 'present' | 'absent') => void;
  testID?: string;
}) {
  const t = CIRCLE[tone];
  const inactive = !student.available;
  const locked = tone === 'ran';
  const disabled = inactive || locked;
  const word = inactive ? 'Inactive' : t.word;
  const sub = inactive ? 'No longer active' : (note ?? t.word);
  return (
    <View
      testID={testID}
      className={cn(
        'min-h-[60px] flex-row items-center gap-2 rounded-xl border py-1.5 pl-2.5 pr-1.5',
        changed ? 'bg-amber-50' : 'bg-card',
        focused
          ? 'border-foreground border-2'
          : tone === 'absent'
            ? 'border-red-200'
            : 'border-border',
        disabled && 'opacity-55',
      )}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Roll ${student.roll}, ${student.name}, ${word}`}
        accessibilityHint={disabled ? undefined : 'Switches between present and absent'}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onToggle}
        className="min-w-0 flex-1 flex-row items-center gap-2.5 self-stretch active:opacity-70"
      >
        <View className={cn('h-9 w-9 items-center justify-center rounded-full', t.box)}>
          <Text size="sm" weight="semibold" tabular className={t.text}>
            {student.roll}
          </Text>
        </View>
        <View className="min-w-0 flex-1">
          <Text size="sm" weight="medium" numberOfLines={1}>
            {student.name}
          </Text>
          <Text
            size="xs"
            numberOfLines={1}
            className={
              changed
                ? 'text-amber-700'
                : tone === 'absent'
                  ? 'text-red-700'
                  : tone === 'present'
                    ? 'text-emerald-700'
                    : 'text-slate-500'
            }
          >
            {sub}
          </Text>
        </View>
      </Pressable>
      {disabled ? (
        <View
          className={cn(
            'rounded-full border px-2.5 py-1',
            inactive ? 'border-border bg-background' : 'border-amber-200 bg-amber-100',
          )}
        >
          <Text size="xs" weight="semibold" className={inactive ? 'text-slate-500' : t.text}>
            {word}
          </Text>
        </View>
      ) : (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={`${student.name} attendance`}
          className="border-border bg-card flex-row gap-0.5 rounded-lg border p-0.5"
        >
          {(['present', 'absent'] as const).map((st) => {
            const on = tone === st;
            return (
              <Pressable
                key={st}
                testID={testID ? `${testID}-${st}` : undefined}
                accessibilityRole="radio"
                accessibilityLabel={st === 'present' ? 'Present' : 'Absent'}
                accessibilityState={{ checked: on }}
                onPress={() => onMark(st)}
                className={cn(
                  'h-9 w-9 items-center justify-center rounded-md active:opacity-70',
                  on && (st === 'present' ? 'bg-emerald-600' : 'bg-red-600'),
                )}
              >
                <Icon
                  icon={st === 'present' ? Check : XIcon}
                  size={18}
                  rawColor={on ? '#ffffff' : st === 'present' ? '#007a55' : '#c10007'}
                />
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}
