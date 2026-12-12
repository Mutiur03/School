/**
 * Day and time for a scheduled notice: a month calendar (past days off) beside a clock with hour
 * and minute steppers, AM / PM and quick times. Same on web and phone; no system picker needed.
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import {
  clampTime,
  clockText,
  dhakaYmd,
  fromClock,
  minTime,
  MONTH_NAMES,
  monthGrid,
  monthOf,
  QUICK_TIMES,
  setPm,
  shiftMonth,
  stepHour,
  stepMinute,
  toClock,
  WEEKDAYS,
} from './schedule-model';

export function SchedulePicker({
  date,
  time,
  onDate,
  onTime,
  invalid,
}: {
  date: string;
  time: string;
  onDate: (ymd: string) => void;
  onTime: (hhmm: string) => void;
  invalid?: boolean;
}) {
  const today = dhakaYmd();
  const [shown, setShown] = useState(() => monthOf(date || today));
  const current = monthOf(today);
  const atCurrent = shown.year === current.year && shown.month === current.month;
  const clock = toClock(time);
  const now = new Date();
  const min = minTime(date, today, now);
  /** Nothing earlier than now on today's date. */
  const put = (t: string) => onTime(clampTime(t, min));
  const pickDay = (ymd: string) => {
    onDate(ymd);
    const earliest = minTime(ymd, today, now);
    if (time < earliest) onTime(earliest);
  };

  return (
    <View
      testID="notice-schedule"
      className={cn(
        'gap-4 rounded-xl border p-3',
        invalid ? 'border-destructive' : 'border-border',
      )}
    >
      <View className="min-w-0 gap-2">
        <View className="flex-row items-center justify-between">
          <Text size="sm" weight="semibold" color="heading">
            {`${MONTH_NAMES[shown.month]} ${shown.year}`}
          </Text>
          <View className="flex-row gap-1">
            <NavButton
              label="Previous month"
              icon={ChevronLeft}
              disabled={atCurrent}
              onPress={() => setShown(shiftMonth(shown, -1))}
            />
            <NavButton
              label="Next month"
              icon={ChevronRight}
              onPress={() => setShown(shiftMonth(shown, 1))}
            />
          </View>
        </View>
        <View className="flex-row">
          {WEEKDAYS.map((w) => (
            <View key={w} className="flex-1 items-center py-1">
              <Text size="xs" color="mutedForeground">
                {w}
              </Text>
            </View>
          ))}
        </View>
        {monthGrid(shown).map((week) => (
          <View key={week[0]!.ymd} className="flex-row">
            {week.map((d) => {
              const past = d.ymd < today;
              const on = d.ymd === date;
              if (!d.inMonth) return <View key={d.ymd} className="h-10 flex-1" />;
              return (
                <View key={d.ymd} className="h-10 flex-1 items-center justify-center">
                  <Pressable
                    testID={`notice-day-${d.ymd}`}
                    accessibilityRole="button"
                    accessibilityLabel={d.ymd}
                    accessibilityState={{ selected: on, disabled: past }}
                    disabled={past}
                    onPress={() => pickDay(d.ymd)}
                    className={cn(
                      'h-9 w-9 items-center justify-center rounded-full active:opacity-70',
                      on ? 'bg-primary' : 'hover:bg-muted',
                      !on && d.ymd === today && 'border-primary border',
                      past && 'opacity-35',
                    )}
                  >
                    <Text
                      size="sm"
                      weight={on || d.ymd === today ? 'semibold' : 'regular'}
                      color={on ? 'primaryForeground' : 'foreground'}
                      tabular
                    >
                      {String(d.day)}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ))}
      </View>

      <View className="border-border gap-3 border-t pt-3">
        <View className="flex-row items-center gap-1.5">
          <Icon icon={Clock} size={14} color="mutedForeground" />
          <Text size="sm" weight="semibold" color="heading">
            Time
          </Text>
          <Text size="xs" color="mutedForeground">
            Bangladesh time
          </Text>
        </View>
        <View className="flex-row flex-wrap items-center gap-x-5 gap-y-3">
          <View className="flex-row items-center gap-2">
            <Stepper
              testID="notice-hour"
              label="hour"
              value={String(clock.hour)}
              min={1}
              max={12}
              onSet={(hour) => put(fromClock({ ...clock, hour }))}
              onUp={() => put(stepHour(time, 1))}
              onDown={() => put(stepHour(time, -1))}
            />
            <Text size="xl" weight="bold" color="mutedForeground">
              :
            </Text>
            <Stepper
              testID="notice-minute"
              label="minute"
              value={String(clock.minute).padStart(2, '0')}
              min={0}
              max={59}
              onSet={(minute) => put(fromClock({ ...clock, minute }))}
              onUp={() => put(stepMinute(time, 1))}
              onDown={() => put(stepMinute(time, -1))}
            />
            <View className="bg-muted ml-1 gap-1 rounded-lg p-1">
              {[false, true].map((pm) => (
                <Pressable
                  key={String(pm)}
                  testID={`notice-${pm ? 'pm' : 'am'}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: clock.pm === pm, disabled: setPm(time, pm) < min }}
                  disabled={setPm(time, pm) < min}
                  onPress={() => put(setPm(time, pm))}
                  className={cn(
                    'h-9 w-12 items-center justify-center rounded-md active:opacity-70',
                    clock.pm === pm && 'bg-background shadow-sm',
                    setPm(time, pm) < min && 'opacity-35',
                  )}
                >
                  <Text
                    size="sm"
                    weight="semibold"
                    color={clock.pm === pm ? 'foreground' : 'mutedForeground'}
                  >
                    {pm ? 'PM' : 'AM'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View className="min-w-48 flex-1 flex-row flex-wrap gap-1.5">
            {QUICK_TIMES.map((q) => (
              <Pressable
                key={q.time}
                testID={`notice-quick-${q.time}`}
                accessibilityRole="button"
                accessibilityLabel={`${q.label}, ${clockText(q.time)}`}
                accessibilityState={{ disabled: q.time < min }}
                disabled={q.time < min}
                onPress={() => put(q.time)}
                className={cn(
                  'min-h-11 flex-1 basis-[45%] items-center justify-center rounded-lg border px-2.5 py-1 active:opacity-70',
                  time === q.time ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted',
                  q.time < min && 'opacity-35',
                )}
              >
                <Text size="xs" weight="medium">
                  {q.label}
                </Text>
                <Text size="xs" color="mutedForeground" tabular>
                  {clockText(q.time)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}

function NavButton({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon: typeof ChevronLeft;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'border-border h-8 w-8 items-center justify-center rounded-full border active:opacity-70',
        disabled ? 'opacity-35' : 'hover:bg-muted',
      )}
    >
      <Icon icon={icon} size={16} color="foreground" />
    </Pressable>
  );
}

/** Two digits you can type; committed on blur / Enter when it is a number in range. */
function NumberField({
  value,
  label,
  min,
  max,
  onSet,
}: {
  value: string;
  label: string;
  min: number;
  max: number;
  onSet: (n: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const n = Number(text);
    if (text !== '' && n >= min && n <= max) onSet(n);
    setText(null);
  };
  return (
    <Input
      kind="number"
      value={text ?? value}
      onChangeText={(t) => setText(t.replace(/\D/g, '').slice(0, 2))}
      onFocus={() => setText(value)}
      onBlur={commit}
      onSubmitEditing={commit}
      selectTextOnFocus
      maxLength={2}
      stateIcon={false}
      chain={false}
      accessibilityLabel={label}
      className="w-full text-center"
    />
  );
}

function Stepper({
  value,
  label,
  min,
  max,
  onSet,
  onUp,
  onDown,
  testID,
}: {
  value: string;
  label: string;
  min: number;
  max: number;
  onSet: (n: number) => void;
  onUp: () => void;
  onDown: () => void;
  testID: string;
}) {
  return (
    <View className="bg-muted w-[72px] items-center rounded-lg px-1 py-0.5" testID={testID}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Later ${label}`}
        onPress={onUp}
        hitSlop={6}
        className="h-7 w-12 items-center justify-center active:opacity-60"
      >
        <Icon icon={ChevronUp} size={16} color="mutedForeground" />
      </Pressable>
      <NumberField value={value} label={`${label}`} min={min} max={max} onSet={onSet} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Earlier ${label}`}
        onPress={onDown}
        hitSlop={6}
        className="h-7 w-12 items-center justify-center active:opacity-60"
      >
        <Icon icon={ChevronDown} size={16} color="mutedForeground" />
      </Pressable>
    </View>
  );
}
