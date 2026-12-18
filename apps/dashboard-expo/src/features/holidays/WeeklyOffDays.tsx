/**
 * "Weekly off days" on the Holidays page, as in the weekly off day mockup.
 * - Phone and tablet: a card with a calendar icon, the off days in large type, the "Classes run …"
 *   line and a Change button that opens a sheet (dialog on tablet) of day toggles in a 4-column
 *   grid, Saturday first. A green line confirms the save.
 * - Laptop: the same setting edited inline, seven toggles in one row (full names with "Off" /
 *   "School day" under them from 1280px, short names below that), and Discard / Save changes
 *   once something changed.
 * Saves with PATCH /api/school; admin home, attendance and the calendars read the same setting.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { CalendarDays, Check } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import {
  classesRunText,
  offDaysText,
  sameDays,
  toggleDay,
  WEEK_ORDER,
  WEEKDAY_NAMES,
  WEEKDAY_SHORT,
  useWeeklyOffDays,
} from '@/features/school/weekly-off';
import { useMinWidth } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import { schoolInfoQuery } from '@/tenant/school-info-query';
import { useTenant } from '@/tenant/TenantProvider';

const NOTE =
  'Attendance already taken on these days stays as it is. Teachers can still take attendance on an off day if the school opens.';

function useSaveWeeklyOff(onSaved: () => void) {
  const { school } = useApi();
  const { resolution } = useTenant();
  const queryClient = useQueryClient();
  return useAdminMutation({
    mutationFn: (next: number[]) => school.setWeeklyOffDays(next),
    invalidate: [['dashboard']],
    success: 'Weekly off days saved',
    failure: 'Error saving weekly off days',
    onSuccess: () => {
      // The off days live in the shared school-info query (not under the private prefix).
      void queryClient.invalidateQueries({
        queryKey: schoolInfoQuery(resolution.tenantKey, school).queryKey,
      });
      onSaved();
    },
  });
}

/**
 * One day toggle: dark when the day is off. `row` is the laptop's 52px toggle sharing a row;
 * `detail` adds "Off" / "School day" under the name where the row is wide enough for it.
 */
function DayToggle({
  day,
  on,
  label,
  row,
  detail,
  onPress,
}: {
  day: number;
  on: boolean;
  label: string;
  row?: boolean;
  detail?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${WEEKDAY_NAMES[day]}, ${on ? 'off' : 'school day'}`}
      onPress={onPress}
      testID={`weekly-off-${day}`}
      className={cn(
        'min-w-0 items-center justify-center rounded-xl border px-1',
        // In a row (laptop) the toggles share the width; in the phone grid each fills its cell.
        row ? 'h-[52px] flex-1' : 'h-12 w-full',
        on ? 'border-foreground bg-foreground' : 'border-border bg-card hover:bg-accent',
      )}
    >
      <Text size="sm" weight="semibold" numberOfLines={1} color={on ? 'background' : 'foreground'}>
        {label}
      </Text>
      {detail ? (
        <Text size="xs" numberOfLines={1} color={on ? 'background' : 'mutedForeground'}>
          {on ? 'Off' : 'School day'}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** "Classes run …" for the draft, red when every day is off. */
function DraftSummary({ draft, size = 'sm' }: { draft: number[]; size?: 'sm' | 'xs' }) {
  return (
    <Text
      size={size}
      color={draft.length === 7 ? 'destructive' : 'foreground'}
      accessibilityLiveRegion="polite"
      testID="weekly-off-summary"
    >
      {classesRunText(draft)}
    </Text>
  );
}

export function SavedLine() {
  return (
    <View
      accessibilityRole="alert"
      className="flex-row items-center gap-2 rounded-[10px] bg-emerald-50 px-2.5 py-2 dark:bg-emerald-950"
      testID="weekly-off-saved"
    >
      <Icon icon={Check} size={16} rawColor="#059669" />
      <Text size="xs" className="min-w-0 flex-1 text-emerald-800 dark:text-emerald-200">
        Saved. Admin home and attendance use these days from today.
      </Text>
    </View>
  );
}

/**
 * The Change sheet (dialog on wider screens): `open()` starts a draft from the saved days,
 * `dialog` is rendered by the caller, `saved` turns true after a save. Used by the card below
 * and by the Settings page.
 */
export function useWeeklyOffChange() {
  const { days, query } = useWeeklyOffDays();
  const [draft, setDraft] = useState<number[] | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useSaveWeeklyOff(() => {
    setDraft(null);
    setSaved(true);
  });

  const allOff = (draft?.length ?? 0) === 7;
  const close = () => (save.isPending ? undefined : setDraft(null));

  const dialog = (
    <Dialog
      open={draft !== null}
      onClose={close}
      size="md"
      title="Weekly off days"
      description="Pick the days the school is closed every week."
      testID="weekly-off-form"
      footer={
        <>
          <Button variant="outline" label="Cancel" onPress={close} disabled={save.isPending} />
          <Button
            label={save.isPending ? 'Saving…' : 'Save'}
            onPress={() => draft && save.mutate(draft)}
            disabled={save.isPending || allOff}
            testID="weekly-off-save"
          />
        </>
      }
    >
      {draft ? (
        <>
          {/* The mockup's 4-column grid: Sat Sun Mon Tue, then Wed Thu Fri. */}
          <View className="-m-1 flex-row flex-wrap">
            {WEEK_ORDER.map((d) => (
              <View key={d} className="w-1/4 p-1">
                <DayToggle
                  day={d}
                  on={draft.includes(d)}
                  label={WEEKDAY_SHORT[d]!}
                  onPress={() => setDraft(toggleDay(draft, d))}
                />
              </View>
            ))}
          </View>
          <DraftSummary draft={draft} />
          <View className="bg-muted rounded-[10px] px-3 py-2.5">
            <Text size="xs" color="mutedForeground">
              {NOTE}
            </Text>
          </View>
        </>
      ) : null}
    </Dialog>
  );

  return {
    days,
    query,
    saved,
    ready: !query.isPending,
    open: () => {
      setSaved(false);
      setDraft([...days]);
    },
    dialog,
  };
}

/** Phone and tablet: the summary card with a Change sheet. */
export function WeeklyOffDaysCard() {
  const { days, query, saved, open, dialog } = useWeeklyOffChange();

  return (
    <>
      <View
        accessibilityLabel="Weekly off days"
        className="border-border bg-card gap-3 rounded-[14px] border p-3.5"
        testID="weekly-off-days"
      >
        <View className="flex-row items-start gap-3">
          <View className="bg-muted h-10 w-10 items-center justify-center rounded-[10px]">
            <Icon icon={CalendarDays} size={20} />
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text size="sm" weight="semibold" accessibilityRole="header">
              Weekly off days
            </Text>
            <Text size="xl" weight="semibold" testID="weekly-off-text">
              {query.isPending ? 'Loading…' : offDaysText(days)}
            </Text>
            {query.isPending ? null : (
              <Text size="xs" color="mutedForeground">
                {classesRunText(days)}
              </Text>
            )}
          </View>
          <Button
            variant="outline"
            size="sm"
            label="Change"
            onPress={open}
            disabled={query.isPending}
            testID="weekly-off-change"
          />
        </View>
        {saved ? <SavedLine /> : null}
      </View>
      {dialog}
    </>
  );
}

/** Laptop: the setting edited in place, seven toggles in a row. */
export function WeeklyOffDaysEditor() {
  const { days, query } = useWeeklyOffDays();
  const wide = useMinWidth('xl');
  const [draft, setDraft] = useState<number[] | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useSaveWeeklyOff(() => {
    setDraft(null);
    setSaved(true);
  });

  const current = draft ?? days;
  const dirty = draft !== null && !sameDays(draft, days);
  const allOff = current.length === 7;

  return (
    <View
      accessibilityLabel="Weekly off days"
      className="border-border bg-card gap-3.5 rounded-[14px] border p-5"
      testID="weekly-off-days"
    >
      <View className="flex-row items-start justify-between gap-4">
        <View className="min-w-0 flex-1">
          <Text size="base" weight="semibold" accessibilityRole="header">
            Weekly off days
          </Text>
          <Text size="sm" color="mutedForeground">
            The days the school is closed every week. Admin home and attendance skip them.
          </Text>
        </View>
        {dirty ? (
          <View className="flex-row gap-2">
            <Button
              variant="outline"
              size="sm"
              label="Discard"
              onPress={() => setDraft(null)}
              disabled={save.isPending}
              testID="weekly-off-discard"
            />
            <Button
              size="sm"
              label={save.isPending ? 'Saving…' : 'Save changes'}
              onPress={() => save.mutate(current)}
              disabled={save.isPending || allOff}
              testID="weekly-off-save"
            />
          </View>
        ) : null}
      </View>
      <View className="flex-row gap-2">
        {WEEK_ORDER.map((d) => (
          <DayToggle
            key={d}
            day={d}
            row
            detail={wide}
            on={current.includes(d)}
            label={wide ? WEEKDAY_NAMES[d] : WEEKDAY_SHORT[d]!}
            onPress={() => {
              if (query.isPending || save.isPending) return;
              setSaved(false);
              setDraft(toggleDay(current, d));
            }}
          />
        ))}
      </View>
      <View className="flex-row flex-wrap items-center gap-2">
        {query.isPending ? (
          <Text size="xs" color="mutedForeground">
            Loading…
          </Text>
        ) : (
          <DraftSummary draft={current} size="xs" />
        )}
        {saved && !dirty ? (
          <Text
            size="xs"
            accessibilityRole="alert"
            className="text-emerald-800 dark:text-emerald-300"
          >
            Saved.
          </Text>
        ) : null}
      </View>
    </View>
  );
}
