/**
 * Roll call: one student at a time with two large buttons. Each tap marks and moves on; Undo
 * steps back and restores the previous mark. Starts at the first student with no mark yet.
 * A progress line ("Student 12 of 32", "21 left") sits on top, the next three names under the
 * buttons, and the done state counts present, absent and skipped (mockup "Roll call").
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Check, Undo2 } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import type { AttendanceStatus, AttendanceStudent } from '@/lib/api';
import { cn } from '@/lib/utils';
import { markCell, recordedStatus, rollCallSummary, type LocalEdits } from '../model';
import { useWebKeys } from '../wide/useWebKeys';

export function RollCall({
  queue,
  saved,
  edits,
  setEdits,
  day,
  onFinish,
  keys = false,
  wide = false,
  onDone,
}: {
  /** Markable students in list order (see `rollCallQueue`). */
  queue: readonly AttendanceStudent[];
  saved: Record<string, AttendanceStatus>;
  edits: LocalEdits;
  setEdits: (next: LocalEdits) => void;
  day: number;
  /** "Back to list" from the done state. */
  onFinish: () => void;
  /** Laptops: P marks present, A absent, U undoes (web only). */
  keys?: boolean;
  /** Tablet / laptop size: a capped card, a bigger roll number, no tick circle when done. */
  wide?: boolean;
  /** Told when the last student is marked or skipped (and again when Undo goes back). */
  onDone?: (done: boolean) => void;
}) {
  const firstOpen = useMemo(() => {
    const i = queue.findIndex((s) => recordedStatus(edits, saved, s.id, day) === null);
    return i < 0 ? queue.length : i;
    // Only where roll call opens; later marks move the index themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [index, setIndex] = useState(firstOpen);
  const [history, setHistory] = useState<{ index: number; edits: LocalEdits }[]>([]);

  const current = queue[index];
  const done = !current;
  useEffect(() => onDone?.(done), [done, onDone]);
  const status = current ? recordedStatus(edits, saved, current.id, day) : null;
  const next = queue.slice(index + 1, index + 4);
  const tally = useMemo(() => {
    const t = { present: 0, absent: 0, unmarked: 0 };
    for (const s of queue) {
      const st = recordedStatus(edits, saved, s.id, day);
      if (st === 'present') t.present++;
      else if (st === 'absent') t.absent++;
      else t.unmarked++;
    }
    return t;
  }, [queue, edits, saved, day]);
  const last = history[history.length - 1];
  const lastName = last ? queue[last.index]?.name : undefined;

  const mark = (value: 'present' | 'absent') => {
    if (!current) return;
    setHistory((h) => [...h, { index, edits }]);
    setEdits(markCell(edits, saved, current.id, day, value));
    setIndex(index + 1);
  };
  const skip = () => {
    if (!current) return;
    setHistory((h) => [...h, { index, edits }]);
    setIndex(index + 1);
  };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setEdits(last.edits);
    setIndex(last.index);
  };

  useWebKeys(keys, ({ key, ctrl }) => {
    if (ctrl) return false;
    const k = key.toLowerCase();
    if (k === 'p' && current) mark('present');
    else if (k === 'a' && current) mark('absent');
    else if (k === 'u' && history.length) undo();
    else return false;
    return true;
  });

  if (done) {
    return (
      <View testID="att-rollcall-done" className="items-center gap-3 px-6 py-12">
        {wide ? null : (
          <View className="h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
            <Icon icon={Check} size={32} rawColor="#007a55" />
          </View>
        )}
        <Text
          weight="semibold"
          className={cn('text-center', wide ? 'text-[22px] leading-7' : 'text-xl')}
        >
          Everyone is marked
        </Text>
        <Text size="sm" color="mutedForeground" tabular className="text-center">
          {rollCallSummary(tally)}
        </Text>
        <Button
          variant="outline"
          size="lg"
          className="mt-1"
          label={wide ? 'Check the class view' : 'Check the list'}
          onPress={onFinish}
          testID="att-rollcall-list"
        />
      </View>
    );
  }

  const firstName = (name?: string) => name?.split(' ')[0] ?? name;
  const kbd = (k: string, light = false) =>
    keys ? (
      <View
        className={cn(
          'rounded-md border px-1.5 py-px',
          light ? 'border-white/40' : 'border-red-300',
        )}
      >
        <Text size="xs" weight="semibold" className={light ? 'text-white' : 'text-red-700'}>
          {k}
        </Text>
      </View>
    ) : null;

  return (
    <View testID="att-rollcall" className={cn('gap-3', wide ? 'py-2' : 'flex-1 px-3 pb-3 pt-3')}>
      <View className="gap-2">
        <View className="flex-row items-center justify-between">
          <Text size="sm" color="mutedForeground" tabular>
            {`Student ${index + 1} of ${queue.length}`}
          </Text>
          <Text size="sm" color="mutedForeground" tabular>
            {`${queue.length - index} left`}
          </Text>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: queue.length, now: index }}
          className="bg-muted h-1.5 overflow-hidden rounded-full"
        >
          <View
            className="h-full rounded-full bg-slate-900"
            style={{ width: `${queue.length ? (index / queue.length) * 100 : 0}%` }}
          />
        </View>
      </View>
      <View
        className={cn(
          'border-border bg-card items-center justify-center gap-1 rounded-[20px] border px-5 py-6',
          wide ? 'max-h-[300px] min-h-[180px]' : 'flex-1',
        )}
      >
        <Text size="sm" color="mutedForeground">
          Roll
        </Text>
        <Text
          tabular
          weight="bold"
          className={wide ? 'text-[72px] leading-[80px]' : 'text-[64px] leading-[72px]'}
        >
          {current.roll}
        </Text>
        <Text
          weight="semibold"
          className={cn('text-center', wide ? 'text-2xl' : 'text-[22px] leading-7')}
          accessibilityRole="header"
        >
          {current.name}
        </Text>
        {status ? (
          <Text size="sm" color="mutedForeground">
            {`Now: ${status === 'present' ? 'Present' : 'Absent'}`}
          </Text>
        ) : null}
      </View>
      <View className="flex-row gap-3">
        <Pressable
          testID="att-rc-absent"
          accessibilityRole="button"
          accessibilityLabel={`${current.name} absent`}
          onPress={() => mark('absent')}
          className={cn(
            'min-h-[72px] flex-1 flex-row items-center justify-center gap-2 rounded-2xl border-2 border-red-300 bg-red-50 active:opacity-70',
            status === 'absent' && 'border-red-500',
          )}
        >
          <Text weight="bold" className="text-lg text-red-700">
            Absent
          </Text>
          {kbd('A')}
        </Pressable>
        <Pressable
          testID="att-rc-present"
          accessibilityRole="button"
          accessibilityLabel={`${current.name} present`}
          onPress={() => mark('present')}
          className="min-h-[72px] flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-emerald-700 active:opacity-80"
        >
          <Text weight="bold" className="text-lg text-white">
            Present
          </Text>
          {kbd('P', true)}
        </Pressable>
      </View>
      <View className="flex-row items-center justify-between">
        <Button
          variant="ghost"
          icon={Undo2}
          label={lastName ? `Undo ${firstName(lastName)}` : 'Undo'}
          disabled={!history.length}
          onPress={undo}
          testID="att-rc-undo"
        />
        <Button variant="ghost" label="Skip" onPress={skip} testID="att-rc-skip" />
      </View>
      <Text size="sm" color="mutedForeground" numberOfLines={1} testID="att-rc-next">
        {next.length
          ? `Up next: ${next.map((s) => `${s.roll} ${s.name}`).join(', ')}`
          : 'Up next: nobody, this is the last one'}
      </Text>
      {keys ? (
        <Text size="xs" color="mutedForeground" className="text-center">
          Keys: P present · A absent · U undo
        </Text>
      ) : null}
    </View>
  );
}
