/**
 * Roll call: one student at a time with two large buttons. Each tap marks and moves on; Undo
 * steps back and restores the previous mark. Starts at the first student with no mark yet.
 */
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Check, CheckCircle2, Undo2, XIcon } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import type { AttendanceStatus, AttendanceStudent } from '@/lib/api';
import { cn } from '@/lib/utils';
import { markCell, recordedStatus, type LocalEdits } from '../model';
import { useWebKeys } from '../wide/useWebKeys';

export function RollCall({
  queue,
  saved,
  edits,
  setEdits,
  day,
  onFinish,
  keys = false,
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
  const status = current ? recordedStatus(edits, saved, current.id, day) : null;
  const next = queue.slice(index + 1, index + 3);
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
        <Icon icon={CheckCircle2} size={48} rawColor="#009966" />
        <Text size="xl" weight="semibold" className="text-center">
          Everyone is marked
        </Text>
        <Text size="sm" color="mutedForeground" className="text-center">
          Review the list, then save to send the SMS.
        </Text>
        <View className="flex-row gap-2.5 pt-2">
          {history.length ? (
            <Button variant="outline" size="lg" icon={Undo2} label="Undo" onPress={undo} />
          ) : null}
          <Button size="lg" label="Back to list" onPress={onFinish} testID="att-rollcall-list" />
        </View>
      </View>
    );
  }

  return (
    <View testID="att-rollcall" className="gap-4 px-4 py-2">
      <Text size="sm" color="mutedForeground" tabular className="text-center">
        {`Student ${index + 1} of ${queue.length}`}
      </Text>
      <View className="border-border bg-card items-center gap-1 rounded-2xl border px-5 py-6">
        <Text size="xs" caps weight="semibold" color="mutedForeground">
          Roll
        </Text>
        <Text tabular weight="semibold" className="text-6xl leading-[64px]">
          {current.roll}
        </Text>
        <Text size="xl" weight="semibold" className="text-center" accessibilityRole="header">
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
            'h-[72px] flex-1 flex-row items-center justify-center gap-2 rounded-2xl border-2 border-red-300 bg-red-50 active:opacity-70',
            status === 'absent' && 'border-red-500',
          )}
        >
          <Icon icon={XIcon} size={24} rawColor="#c10007" />
          <Text size="lg" weight="semibold" className="text-red-700">
            Absent
          </Text>
        </Pressable>
        <Pressable
          testID="att-rc-present"
          accessibilityRole="button"
          accessibilityLabel={`${current.name} present`}
          onPress={() => mark('present')}
          className="h-[72px] flex-1 flex-row items-center justify-center gap-2 rounded-2xl bg-emerald-600 active:opacity-80"
        >
          <Icon icon={Check} size={24} rawColor="#ffffff" />
          <Text size="lg" weight="semibold" className="text-white">
            Present
          </Text>
        </Pressable>
      </View>
      <View className="flex-row items-center justify-between">
        <Button
          variant="ghost"
          icon={Undo2}
          label={lastName ? `Undo ${lastName}` : 'Undo'}
          disabled={!history.length}
          onPress={undo}
          testID="att-rc-undo"
        />
        <Button variant="ghost" label="Skip" onPress={skip} testID="att-rc-skip" />
      </View>
      {keys ? (
        <Text size="xs" color="mutedForeground" className="text-center">
          Keys: P present · A absent · U undo
        </Text>
      ) : null}
      {next.length ? (
        <View className="gap-1.5">
          <Text size="xs" caps weight="semibold" color="mutedForeground">
            Up next
          </Text>
          {next.map((s) => (
            <View key={s.id} className="flex-row items-center gap-3 py-1">
              <Text size="sm" tabular color="mutedForeground" className="w-8">
                {s.roll}
              </Text>
              <Text size="sm" numberOfLines={1} className="flex-1">
                {s.name}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
