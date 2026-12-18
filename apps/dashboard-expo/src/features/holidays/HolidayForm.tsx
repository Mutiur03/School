/**
 * Add / edit holiday (mockup "Laptop: add holiday", "Phone: add holiday", forms redrawn Dec 18):
 * Name, One day / Several days, From and To side by side (or one Date), a three-part strip with
 * the day count, school days off and the days that are weekly off days already, Fixed date /
 * Moon date (is_optional: the date depends on the moon sighting) and an optional Note.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Dialog } from '@/components/ui/Dialog';
import { Trash2 } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { Labeled } from '@/features/students/popups/parts';
import type { Holiday, HolidayInput } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  dayCount,
  dayName,
  dayValue,
  isOffDay,
  offDaysShort,
  schoolDaysOff,
  validateHoliday,
} from './model';

type Errors = Partial<Record<keyof HolidayInput, string>>;

// React Native's numeric flex (basis 0): NativeWind's flex-1 sizes to content on Android.
const COL = { flex: 1 } as const;

const EMPTY: HolidayInput = {
  title: '',
  start_date: '',
  end_date: '',
  description: '',
  is_optional: false,
};

function plainErrors(e: Errors): Errors {
  const out: Errors = {};
  if (e.title) out.title = 'Give the holiday a name.';
  if (e.start_date) out.start_date = 'Pick the date.';
  if (e.end_date)
    out.end_date = /before/.test(e.end_date)
      ? 'The last day can’t be before the first.'
      : 'Pick the last day.';
  return out;
}

/** 9 days | 7 school days off | 2 Fri/Sat, already off. */
function CountStrip({
  start,
  end,
  offDays,
}: {
  start: string;
  end: string;
  offDays: readonly number[];
}) {
  const n = dayCount({ start_date: start, end_date: end });
  const s = schoolDaysOff({ start_date: start, end_date: end }, offDays);
  const cells = [
    { n, label: n === 1 ? 'day' : 'days', cls: 'text-foreground' },
    { n: s, label: s === 1 ? 'school day off' : 'school days off', cls: 'text-red-700' },
    {
      n: n - s,
      label: offDays.length ? `${offDaysShort(offDays)}, already off` : 'already off',
      cls: 'text-slate-500',
    },
  ];
  return (
    <View
      accessibilityRole="summary"
      testID="holiday-counts"
      className="border-border flex-row rounded-[12px] border bg-slate-50 dark:bg-slate-900"
    >
      {cells.map((c, i) => (
        <View
          key={i}
          style={COL}
          className={cn('min-w-0 px-3 py-2.5', i > 0 && 'border-border border-l')}
        >
          <Text weight="bold" tabular className={cn('text-xl leading-6', c.cls)}>
            {c.n}
          </Text>
          <Text className="text-xs leading-4 text-slate-500" numberOfLines={2}>
            {c.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function HolidayForm({
  open,
  editing,
  year,
  offDays,
  busy,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  editing: Holiday | null;
  year: number;
  offDays: readonly number[];
  busy: boolean;
  onClose: () => void;
  onSave: (input: HolidayInput) => void;
  onDelete: (h: Holiday) => void;
}) {
  const [form, setForm] = useState<HolidayInput>(EMPTY);
  const [several, setSeveral] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (editing) {
      setForm({
        title: editing.title,
        start_date: editing.start_date,
        end_date: editing.end_date,
        description: editing.description ?? '',
        is_optional: editing.is_optional,
      });
      setSeveral(dayCount(editing) > 1);
    } else {
      setForm({ ...EMPTY });
      setSeveral(false);
    }
  }, [open, editing]);

  const set = (patch: Partial<HolidayInput>) => setForm((f) => ({ ...f, ...patch }));
  const end = several ? form.end_date : form.start_date;
  const datesOk =
    !Number.isNaN(dayValue(form.start_date)) &&
    !Number.isNaN(dayValue(end)) &&
    end >= form.start_date;

  const submit = () => {
    const input = { ...form, title: form.title.trim(), end_date: end || form.start_date };
    const e = plainErrors(validateHoliday(input));
    setErrors(e);
    if (Object.keys(e).length === 0) onSave(input);
  };

  const oneDayOff =
    !several && isOffDay(form.start_date, offDays)
      ? `${dayName(form.start_date)} is a weekly off day already.`
      : null;

  return (
    <Dialog
      open={open}
      onClose={busy ? () => {} : onClose}
      title={editing ? 'Edit holiday' : 'Add holiday'}
      description={`Holidays in ${form.start_date ? form.start_date.slice(0, 4) : year}`}
      size="xl"
      testID="holiday-form"
      footer={
        <>
          {editing ? (
            <Button
              variant="ghost"
              label="Delete"
              icon={Trash2}
              className="mr-auto"
              disabled={busy}
              onPress={() => onDelete(editing)}
            />
          ) : null}
          <Button variant="outline" label="Cancel" onPress={onClose} disabled={busy} />
          <Button
            label={busy ? 'Saving…' : editing ? 'Save changes' : 'Add holiday'}
            onPress={submit}
            disabled={busy}
            testID="holiday-submit"
          />
        </>
      }
    >
      <View className="gap-[18px]">
        <Labeled label="Name" error={errors.title}>
          <Input
            testID="holiday-title"
            accessibilityLabel="Name"
            placeholder="e.g. Eid-ul-Fitr vacation"
            value={form.title}
            invalid={!!errors.title}
            onChangeText={(title) => set({ title })}
          />
        </Labeled>

        <Labeled label="How long?">
          <SegmentedControl
            fill
            size="lg"
            accessibilityLabel="How long?"
            value={several ? 'several' : 'one'}
            onChange={(v) => setSeveral(v === 'several')}
            segments={[
              { value: 'one', label: 'One day', testID: 'holiday-one-day' },
              { value: 'several', label: 'Several days', testID: 'holiday-several-days' },
            ]}
          />
        </Labeled>

        {several ? (
          <View className="flex-row gap-3">
            <View className="min-w-0" style={COL}>
              <Labeled label="From" error={errors.start_date}>
                <DateInput
                  testID="holiday-start"
                  label="From"
                  value={form.start_date}
                  invalid={!!errors.start_date}
                  onChange={(start_date) =>
                    set({
                      start_date,
                      end_date: form.end_date && form.end_date >= start_date ? form.end_date : '',
                    })
                  }
                />
              </Labeled>
            </View>
            <View className="min-w-0" style={COL}>
              <Labeled label="To" error={errors.end_date}>
                <DateInput
                  testID="holiday-end"
                  label="To"
                  value={form.end_date}
                  invalid={!!errors.end_date}
                  onChange={(end_date) => set({ end_date })}
                />
              </Labeled>
            </View>
          </View>
        ) : (
          <Labeled label="Date" error={errors.start_date} hint={oneDayOff}>
            <DateInput
              testID="holiday-start"
              label="Date"
              value={form.start_date}
              invalid={!!errors.start_date}
              onChange={(start_date) => set({ start_date })}
            />
          </Labeled>
        )}

        {several && datesOk ? (
          <CountStrip start={form.start_date} end={end} offDays={offDays} />
        ) : null}

        <Labeled
          label="Kind of date"
          hint={
            form.is_optional
              ? 'Moon dates get a tag so you can fix them when the date is announced.'
              : 'The same date every year.'
          }
        >
          <SegmentedControl
            fill
            size="lg"
            accessibilityLabel="Fixed or moon date"
            value={form.is_optional ? 'moon' : 'fixed'}
            onChange={(v) => set({ is_optional: v === 'moon' })}
            segments={[
              { value: 'fixed', label: 'Fixed date', testID: 'holiday-fixed' },
              { value: 'moon', label: 'Moon date', testID: 'holiday-moon' },
            ]}
          />
        </Labeled>

        <Labeled label="Note" optional>
          <Input
            testID="holiday-note"
            accessibilityLabel="Note"
            placeholder="e.g. Govt. notice 14/2026"
            value={form.description}
            onChangeText={(description) => set({ description })}
          />
        </Labeled>
      </View>
    </Dialog>
  );
}
