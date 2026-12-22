/**
 * One student on the tablet / laptop running away grid, laid out like the attendance card
 * (attendance/wide/StudentCard): the name switches Here / Ran away, ✓ and the footprints set it
 * directly. Students absent this morning or no longer active are a grey card without buttons.
 */
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Check, Footprints } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import type { AttendanceStudent } from '@/lib/api';
import { cn } from '@/lib/utils';

const EMERALD = '#007a55';
const AMBER = '#bb4d00';

function Roll({ roll, box, text }: { roll: number; box: string; text: string }) {
  return (
    <View className={cn('h-9 w-9 items-center justify-center rounded-full', box)}>
      <Text size="sm" weight="semibold" tabular className={text}>
        {roll}
      </Text>
    </View>
  );
}

export function AwayCard({
  student,
  ranAway,
  changed,
  focused,
  onMark,
  testID,
}: {
  student: AttendanceStudent;
  ranAway: boolean;
  /** Marked here and not saved yet. */
  changed: boolean;
  /** Keyboard focus on laptops (arrow keys move it). */
  focused: boolean;
  onMark: (ranAway: boolean) => void;
  testID?: string;
}) {
  const word = ranAway ? 'Ran away' : 'Here';
  const note = !changed ? word : ranAway ? 'Not saved yet' : 'Changed from ran away, not saved';
  return (
    <View
      testID={testID}
      className={cn(
        'min-h-[60px] flex-row items-center gap-2 rounded-xl border py-1.5 pl-2.5 pr-1.5',
        changed ? 'bg-amber-50' : 'bg-card',
        focused
          ? 'border-foreground border-2'
          : ranAway || changed
            ? 'border-amber-300'
            : 'border-border',
      )}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Roll ${student.roll}, ${student.name}, ${word}`}
        accessibilityHint={ranAway ? 'Marks as here' : 'Marks as ran away'}
        onPress={() => onMark(!ranAway)}
        className="min-w-0 flex-row items-center gap-2.5 self-stretch active:opacity-70"
        style={{ flex: 1 }}
      >
        <Roll
          roll={student.roll}
          box={ranAway ? 'bg-amber-100' : 'bg-emerald-100'}
          text={ranAway ? 'text-amber-800' : 'text-emerald-800'}
        />
        <View className="min-w-0" style={{ flex: 1 }}>
          <Text size="sm" weight="medium" numberOfLines={1}>
            {student.name}
          </Text>
          <Text
            size="xs"
            numberOfLines={1}
            className={ranAway || changed ? 'text-amber-800' : 'text-emerald-700'}
          >
            {note}
          </Text>
        </View>
      </Pressable>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={`${student.name} this afternoon`}
        className="border-border bg-card flex-row gap-0.5 rounded-lg border p-0.5"
      >
        {([false, true] as const).map((away) => {
          const on = ranAway === away;
          return (
            <Pressable
              key={away ? 'away' : 'here'}
              testID={testID ? `${testID}-${away ? 'away' : 'here'}` : undefined}
              accessibilityRole="radio"
              accessibilityLabel={away ? 'Ran away' : 'Here'}
              accessibilityState={{ checked: on }}
              onPress={() => onMark(away)}
              className={cn(
                'h-9 w-9 items-center justify-center rounded-md active:opacity-70',
                on && (away ? 'bg-amber-700' : 'bg-emerald-700'),
              )}
            >
              <Icon
                icon={away ? Footprints : Check}
                size={18}
                rawColor={on ? '#ffffff' : away ? AMBER : EMERALD}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** A student who can't be marked here: absent this morning, without a record, or inactive. */
export function LockedCard({
  student,
  note,
  absent,
  testID,
}: {
  student: AttendanceStudent;
  note: string;
  absent: boolean;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={`Roll ${student.roll}, ${student.name}, ${note}`}
      className="border-border min-h-[60px] flex-row items-center gap-2.5 rounded-xl border bg-slate-100 py-1.5 pl-2.5 pr-3"
    >
      <Roll
        roll={student.roll}
        box={absent ? 'bg-red-100' : 'bg-slate-200'}
        text={absent ? 'text-red-700' : 'text-slate-600'}
      />
      <View className="min-w-0" style={{ flex: 1 }}>
        <Text size="sm" weight="medium" numberOfLines={1} className="text-slate-600">
          {student.name}
        </Text>
        <Text size="xs" numberOfLines={1} className={absent ? 'text-red-700' : 'text-slate-600'}>
          {note}
        </Text>
      </View>
    </View>
  );
}
