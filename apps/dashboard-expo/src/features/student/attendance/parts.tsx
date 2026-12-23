/** Attendance figures and bar, on the student's home and attendance page. */
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { AMBER, Figure, GREEN, RED } from '../parts';
import { daysText, type AttendanceSum } from './model';

export function AttendanceFigures({ s, wide }: { s: AttendanceSum; wide?: boolean }) {
  return (
    <View className={cn('flex-row', wide ? 'gap-6' : 'gap-2.5')} testID="attendance-figures">
      <Figure label="Present" value={s.present} dot={GREEN} />
      <Figure label="Absent" value={s.absent} dot={RED} tone={s.absent ? 'red' : undefined} />
      <Figure label="Ran away" value={s.ranAway} dot={AMBER} />
    </View>
  );
}

/** Present, absent and ran away as parts of one bar. The figures beside it say the same. */
export function AttendanceBar({ s }: { s: AttendanceSum }) {
  const parts = [
    { n: s.present, color: GREEN },
    { n: s.absent, color: RED },
    { n: s.ranAway, color: AMBER },
  ].filter((p) => p.n > 0);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="h-2 flex-row gap-0.5 overflow-hidden rounded-full bg-slate-200"
    >
      {parts.map((p) => (
        <View
          key={p.color}
          style={{ flexGrow: p.n, flexShrink: 1, flexBasis: 0, backgroundColor: p.color }}
        />
      ))}
    </View>
  );
}

/** Home: the month's figures, the bar and one line. */
export function MonthGlance({ s, wide }: { s: AttendanceSum; wide: boolean }) {
  return (
    <View className={wide ? 'gap-3.5 px-5 pb-[18px] pt-4' : 'gap-3 px-4 py-3.5'}>
      <AttendanceFigures s={s} wide={wide} />
      <AttendanceBar s={s} />
      <Text className="text-[13px] leading-[18px] text-slate-500">
        {`Present ${daysText(s)}, ${s.rate ?? 0}%.`}
      </Text>
    </View>
  );
}
