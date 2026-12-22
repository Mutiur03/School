/** One of the teacher's own classes: today's attendance, exam marks and links into its pages. */
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import {
  BarChart3,
  CalendarCheck,
  Check,
  ChevronRight,
  ClipboardList,
  Footprints,
  GraduationCap,
} from '@/components/ui/icons';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { Card } from '@/features/overview/parts';
import { classSectionLabel } from '@/features/school-classes/model';
import { cn } from '@/lib/utils';
import { linkProps } from '@/navigation/linkProps';
import { CLASS_PAGE_HREF, type ClassPage } from './hooks';
import { marksLine, smsText, type HomeClass, type HomeMarks } from './model';

const FLEX = { flex: 1 } as const;
const OK = '#065f46';

/** taken: done today. todo: still to take. off: no school today. unknown: figures of another day. */
export type AttendanceState = 'taken' | 'todo' | 'off' | 'unknown';

function StatePill({ taken }: { taken: boolean }) {
  return (
    <View
      className={cn(
        'h-6 flex-row items-center gap-1 rounded-full px-2.5',
        taken ? 'bg-green-50' : 'bg-amber-50',
      )}
    >
      {taken ? <Check size={12} strokeWidth={2.5} color="#166534" /> : null}
      <Text size="xs" weight="semibold" style={{ color: taken ? '#166534' : '#92400e' }}>
        {taken ? 'Attendance taken' : 'Attendance not taken'}
      </Text>
    </View>
  );
}

function Figure({
  label,
  value,
  dot,
  red,
}: {
  label: string;
  value: number;
  dot: string;
  red?: boolean;
}) {
  return (
    <View style={FLEX} accessible accessibilityLabel={`${label}: ${value}`}>
      <View className="flex-row items-center gap-1.5">
        <View className="h-2 w-2 rounded-full" style={{ backgroundColor: dot }} />
        <Text size="xs" weight="medium" color="mutedForeground">
          {label}
        </Text>
      </View>
      <Text
        weight="semibold"
        tabular
        className="text-2xl leading-[30px]"
        style={red ? { color: '#c10007' } : undefined}
      >
        {value}
      </Text>
    </View>
  );
}

function Progress({ m, width }: { m: HomeMarks; width?: number }) {
  return (
    <View
      className="h-1.5 overflow-hidden rounded-full bg-slate-200"
      style={width ? { width } : undefined}
    >
      <View
        className="bg-primary h-1.5 rounded-full"
        style={{ width: `${(m.done / m.total) * 100}%` }}
      />
    </View>
  );
}

const LINKS: { page: ClassPage; label: string; icon: LucideIcon }[] = [
  { page: 'runningAway', label: 'Running Away', icon: Footprints },
  { page: 'results', label: 'Results', icon: BarChart3 },
  { page: 'students', label: 'Students', icon: GraduationCap },
];

export function ClassCard({
  c,
  state,
  today,
  wide,
  onOpen,
}: {
  c: HomeClass;
  state: AttendanceState;
  today: string;
  wide: boolean;
  onOpen: (page: ClassPage, c: HomeClass) => void;
}) {
  const name = classSectionLabel(c.cls, c.section);
  const sms = c.stats && smsText(c.stats);
  const m = c.marks;
  const marksDone = !!m && m.done === m.total;
  const id = `${c.cls}${c.section}`;
  const link = (page: ClassPage) => linkProps(CLASS_PAGE_HREF[page], () => onOpen(page, c));
  return (
    <Card>
      <View testID={`home-class-${id}`}>
        <View className={cn('flex-row items-center gap-3', wide ? 'px-5 py-3.5' : 'px-3.5 py-3')}>
          <View style={FLEX}>
            <Text
              accessibilityRole="header"
              weight="semibold"
              numberOfLines={1}
              className="text-[17px] leading-6"
            >
              {name}
            </Text>
            {c.students !== null ? (
              <Text color="mutedForeground" className="text-[13px] leading-[18px]">
                {c.students} {c.students === 1 ? 'student' : 'students'}
              </Text>
            ) : null}
          </View>
          {state === 'taken' || state === 'todo' ? <StatePill taken={state === 'taken'} /> : null}
        </View>

        {state === 'taken' && c.stats ? (
          <View className={wide ? 'gap-2 px-5 pb-3.5' : 'gap-1.5 px-3.5 pb-3'}>
            <View className={cn('flex-row', wide ? 'gap-6' : 'gap-2.5')}>
              <Figure label="Present" value={c.stats.present} dot="#009966" />
              <Figure
                label="Absent"
                value={c.stats.absent}
                dot="#e7000b"
                red={c.stats.absent > 0}
              />
              <Figure label="Ran away" value={c.stats.runAwayed} dot="#f59e0b" />
            </View>
            {sms ? (
              <Text color="mutedForeground" className="text-[13px] leading-[18px]">
                {sms.text}
                {sms.failed ? (
                  <Text weight="medium" className="text-[13px]" style={{ color: '#c10007' }}>
                    {sms.text ? ' · ' : ''}
                    {sms.failed}
                  </Text>
                ) : null}
              </Text>
            ) : null}
          </View>
        ) : null}
        {state === 'todo' || state === 'unknown' ? (
          <View className={wide ? 'flex-row px-5 pb-4' : 'px-3.5 pb-3.5'}>
            <Button
              label="Take attendance"
              icon={CalendarCheck}
              href={CLASS_PAGE_HREF.attendance}
              onPress={() => onOpen('attendance', c)}
              className={wide ? 'h-11' : 'h-12'}
              testID={`home-attendance-${id}`}
            />
          </View>
        ) : null}

        {m ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`${m.exam} marks: ${marksLine(m, today)}`}
            {...link('marks')}
            testID={`home-marks-${id}`}
            className={cn(
              'hover:bg-muted/50 active:bg-muted/60 min-h-[60px] flex-row items-center gap-3 border-t border-slate-100 py-2.5',
              wide ? 'px-5' : 'px-3.5',
            )}
          >
            <View
              className={cn(
                'h-9 w-9 items-center justify-center rounded-[10px]',
                marksDone ? 'bg-emerald-50' : 'bg-muted',
              )}
            >
              <Icon
                icon={marksDone ? Check : ClipboardList}
                size={18}
                rawColor={marksDone ? OK : '#334155'}
              />
            </View>
            <View style={FLEX} className={wide ? 'gap-0.5' : 'gap-[5px]'}>
              <Text weight="medium" numberOfLines={1} className="text-[15px] leading-5">
                {m.exam} marks
              </Text>
              <Text
                color="mutedForeground"
                numberOfLines={1}
                className="text-[13px] leading-[17px]"
              >
                {marksLine(m, today)}
              </Text>
              {!wide && !marksDone ? <Progress m={m} /> : null}
            </View>
            {wide && !marksDone ? <Progress m={m} width={160} /> : null}
            <Icon icon={ChevronRight} size={16} color="mutedForeground" />
          </Pressable>
        ) : null}

        <View
          className={cn(
            'flex-row border-t border-slate-100',
            wide ? 'gap-1 px-2 py-1.5' : 'px-1.5 py-1',
          )}
        >
          {LINKS.map((l) => (
            <Pressable
              key={l.page}
              accessibilityRole="link"
              accessibilityLabel={`${l.label}, ${name}`}
              {...link(l.page)}
              testID={`home-${l.page}-${id}`}
              style={wide ? undefined : FLEX}
              className={cn(
                'hover:bg-muted active:bg-muted items-center justify-center rounded-[10px]',
                wide ? 'min-h-11 flex-row gap-2 px-3.5' : 'min-h-[60px] gap-[5px]',
              )}
            >
              <Icon icon={l.icon} size={wide ? 16 : 18} rawColor="#334155" />
              <Text
                size={wide ? 'sm' : 'xs'}
                weight="medium"
                numberOfLines={1}
                className={wide ? undefined : 'leading-4'}
              >
                {l.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Card>
  );
}
