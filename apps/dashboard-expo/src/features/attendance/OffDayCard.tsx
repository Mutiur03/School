/**
 * Attendance on one of the school's weekly off days: a card in place of the roll ("Saturday is a
 * weekly off day … Take attendance anyway"), and a strip over the roll once attendance is being
 * taken on that day (a make-up day), with Undo while nothing is marked yet.
 */
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { CalendarDays } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import type { OffDay } from './model';

export function OffDayCard({
  offDay,
  onAnyway,
  onMonthSheet,
  wide,
}: {
  offDay: OffDay;
  onAnyway: () => void;
  onMonthSheet?: () => void;
  wide?: boolean;
}) {
  return (
    <View
      testID="att-off-day"
      className={cn(
        'border-border bg-card items-center gap-3 rounded-xl border px-5 py-6',
        wide && 'max-w-xl self-center',
      )}
    >
      <View className="bg-muted h-11 w-11 items-center justify-center rounded-full">
        <Icon icon={CalendarDays} size={20} color="mutedForeground" />
      </View>
      <View className="items-center gap-1">
        <Text accessibilityRole="header" weight="semibold" className="text-center text-base">
          {offDay.name} is a weekly off day
        </Text>
        <Text size="sm" color="mutedForeground" className="text-center">
          No attendance is needed today.
          {offDay.back ? ` Classes are back on ${offDay.back}.` : ''}
        </Text>
      </View>
      <View className={cn('w-full gap-2', wide && 'flex-row justify-center')}>
        <Button
          variant="outline"
          label="Take attendance anyway"
          onPress={onAnyway}
          testID="att-off-anyway"
        />
        {onMonthSheet ? (
          <Button variant="ghost" label="Open month sheet" onPress={onMonthSheet} />
        ) : null}
      </View>
      {!wide ? (
        <Text size="xs" color="mutedForeground" className="text-center">
          For a make-up day when the school opens.
        </Text>
      ) : null}
    </View>
  );
}

export function MakeUpDayStrip({ onUndo }: { onUndo?: () => void }) {
  return (
    <View
      testID="att-make-up"
      className="border-border bg-muted flex-row items-center gap-3 rounded-lg border px-3 py-2"
    >
      <Text size="sm" className="min-w-0 flex-1">
        Make-up day. Marks and SMS work as on a school day.
      </Text>
      {onUndo ? <Button variant="ghost" size="sm" label="Undo" onPress={onUndo} /> : null}
    </View>
  );
}
