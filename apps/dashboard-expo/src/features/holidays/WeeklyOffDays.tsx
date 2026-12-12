/**
 * "Weekly off days" on the Holidays page: the school's closed weekdays with a Change button that
 * opens a sheet (phone) or dialog (tablet, laptop) of seven day toggles, Saturday first.
 * Saves with PATCH /api/school; admin home, attendance and the calendars read the same setting.
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SectionCard } from '@/components/ui/SectionCard';
import { Text } from '@/components/ui/Text';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import {
  classesRunText,
  offDaysText,
  toggleDay,
  WEEK_ORDER,
  WEEKDAY_NAMES,
  WEEKDAY_SHORT,
  WEEKLY_OFF_KEY,
  useWeeklyOffDays,
} from '@/features/school/weekly-off';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

function DayToggle({ day, on, onPress }: { day: number; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={WEEKDAY_NAMES[day]}
      onPress={onPress}
      testID={`weekly-off-${day}`}
      className={cn(
        'h-11 min-w-[3.25rem] flex-1 items-center justify-center rounded-lg border',
        on ? 'border-foreground bg-foreground' : 'border-border bg-card hover:bg-accent',
      )}
    >
      <Text size="sm" weight={on ? 'semibold' : 'medium'} color={on ? 'background' : 'foreground'}>
        {WEEKDAY_SHORT[day]}
      </Text>
    </Pressable>
  );
}

export function WeeklyOffDaysCard() {
  const { school } = useApi();
  const { days, query } = useWeeklyOffDays();
  const [draft, setDraft] = useState<number[] | null>(null);

  const save = useAdminMutation({
    mutationFn: (next: number[]) => school.setWeeklyOffDays(next),
    invalidate: [WEEKLY_OFF_KEY, ['dashboard']],
    success: 'Weekly off days saved',
    failure: 'Error saving weekly off days',
    onSuccess: () => setDraft(null),
  });

  const allOff = (draft?.length ?? 0) === 7;
  const close = () => (save.isPending ? undefined : setDraft(null));

  return (
    <>
      <SectionCard
        testID="weekly-off-days"
        title="Weekly off days"
        description={query.isPending ? 'Loading…' : `${offDaysText(days)}. ${classesRunText(days)}`}
        headerAction={
          <Button
            variant="outline"
            size="sm"
            label="Change"
            onPress={() => setDraft([...days])}
            disabled={query.isPending}
            testID="weekly-off-change"
          />
        }
      >
        <View className="flex-row gap-1.5">
          {WEEK_ORDER.map((d) => (
            <View
              key={d}
              className={cn(
                'h-8 flex-1 items-center justify-center rounded-md',
                days.includes(d) ? 'bg-muted' : 'border-border border',
              )}
            >
              <Text
                size="xs"
                weight={days.includes(d) ? 'semibold' : 'regular'}
                color={days.includes(d) ? 'foreground' : 'mutedForeground'}
              >
                {WEEKDAY_SHORT[d]}
              </Text>
            </View>
          ))}
        </View>
      </SectionCard>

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
            <View className="flex-row flex-wrap gap-2">
              {WEEK_ORDER.map((d) => (
                <DayToggle
                  key={d}
                  day={d}
                  on={draft.includes(d)}
                  onPress={() => setDraft(toggleDay(draft, d))}
                />
              ))}
            </View>
            <Text
              size="sm"
              weight="medium"
              color={allOff ? 'destructive' : 'foreground'}
              accessibilityLiveRegion="polite"
            >
              {allOff
                ? 'Keep at least one school day.'
                : `${draft.length ? `${offDaysText(draft)} off` : offDaysText(draft)}. ${classesRunText(draft)}`}
            </Text>
            <Text size="xs" color="mutedForeground">
              Attendance already taken on these days stays as it is. Teachers can still take
              attendance on an off day if the school opens.
            </Text>
          </>
        ) : null}
      </Dialog>
    </>
  );
}
