/**
 * "Copy 2026 holidays to 2027" (mockup "Laptop: copy holidays to next year") and the empty year
 * card that offers it. Same day and month a year on; moon dates start unticked because they move
 * every year. Each ticked holiday is added with POST /api/holidays (no new endpoint).
 */
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { CalendarDays, Check, Copy, Plus } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import type { Holiday } from '@/lib/api';
import { cn } from '@/lib/utils';
import { MoonPill } from './HolidayList';
import { nextYearDates, shortRange } from './model';

export function CopyHolidays({
  open,
  from,
  holidays,
  busy,
  onClose,
  onCopy,
}: {
  open: boolean;
  from: number;
  /** The holidays that start in `from`. */
  holidays: readonly Holiday[];
  busy: boolean;
  onClose: () => void;
  onCopy: (list: Holiday[]) => void;
}) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  useEffect(() => {
    if (open) setPicked(new Set(holidays.filter((h) => !h.is_optional).map((h) => h.id)));
  }, [open, holidays]);
  const n = picked.size;
  const toggle = (id: number) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  return (
    <Dialog
      open={open}
      onClose={busy ? () => {} : onClose}
      title={`Copy ${from} holidays to ${from + 1}`}
      description="Same day and month, one year on. Moon dates start unticked because they move every year."
      size="lg"
      testID="copy-holidays"
      footer={
        <>
          <Button variant="outline" label="Cancel" onPress={onClose} disabled={busy} />
          <Button
            icon={Copy}
            label={busy ? 'Copying…' : `Copy ${n} ${n === 1 ? 'holiday' : 'holidays'}`}
            disabled={busy || n === 0}
            onPress={() => onCopy(holidays.filter((h) => picked.has(h.id)))}
            testID="copy-holidays-submit"
          />
        </>
      }
    >
      <View>
        {holidays.map((h) => {
          const on = picked.has(h.id);
          const next = nextYearDates(h);
          return (
            <Pressable
              key={h.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={h.title}
              onPress={() => toggle(h.id)}
              className="flex-row items-center gap-3 border-t border-slate-100 px-1 py-2.5 dark:border-slate-800"
            >
              <View
                className={cn(
                  'h-5 w-5 items-center justify-center rounded-md border-[1.5px]',
                  on ? 'border-slate-900 bg-slate-900' : 'border-slate-400 bg-white',
                )}
              >
                {on ? <Icon icon={Check} size={14} rawColor="#ffffff" /> : null}
              </View>
              <View className="min-w-0 flex-1">
                <Text
                  weight="semibold"
                  className={cn('text-sm', on ? 'text-foreground' : 'text-slate-500')}
                >
                  {h.title}
                </Text>
                <Text
                  tabular
                  className={cn('text-xs', h.is_optional ? 'text-amber-800' : 'text-slate-500')}
                >
                  {h.is_optional
                    ? `Moon date. Add it when ${from + 1} is announced.`
                    : `${shortRange(next)} ${from + 1}`}
                </Text>
              </View>
              {h.is_optional ? <MoonPill /> : null}
            </Pressable>
          );
        })}
      </View>
    </Dialog>
  );
}

/** "No holidays in 2027 yet" with Copy 2026 holidays (when 2026 has some) and Add holiday. */
export function EmptyYear({
  year,
  canCopy,
  onCopy,
  onAdd,
}: {
  year: number;
  canCopy: boolean;
  onCopy: () => void;
  onAdd: () => void;
}) {
  return (
    <View
      testID="holidays-empty-year"
      className="border-border bg-card items-center gap-2.5 rounded-xl border px-6 py-12"
    >
      <View className="h-[52px] w-[52px] items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
        <Icon icon={CalendarDays} size={24} color="mutedForeground" />
      </View>
      <Text weight="bold" accessibilityRole="header" className="text-center text-[19px]">
        No holidays in {year} yet
      </Text>
      <Text className="max-w-[440px] text-center text-sm leading-5 text-slate-500">
        {canCopy
          ? `Most holidays fall on the same date each year. Copy ${year - 1}’s list and fix the moon dates when the government announces them.`
          : 'Add the school’s holidays for the year.'}
      </Text>
      <View className="mt-1.5 flex-row flex-wrap justify-center gap-2">
        {canCopy ? (
          <Button
            icon={Copy}
            label={`Copy ${year - 1} holidays`}
            onPress={onCopy}
            testID="copy-holidays-open"
          />
        ) : null}
        <Button
          variant={canCopy ? 'outline' : 'default'}
          icon={Plus}
          label="Add holiday"
          onPress={onAdd}
        />
      </View>
    </View>
  );
}
