/**
 * Student details (mockup "Student list"): the header with photo, place and tags, the phone's
 * call buttons, Profile / Attendance tabs, the facts list and the month's attendance. Phones show
 * it in a bottom sheet, tablets in a dialog and laptops in a side panel; the action list (More)
 * is shared too.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { hasGroups } from '@school/shared-schemas';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import {
  Award,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Phone,
  Trash2,
  Undo2,
  UserMinus,
  XIcon,
  type LucideIcon,
} from '@/components/ui/icons';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { MONTHS } from '@/features/student/format';
import { classSectionLabel } from '@/features/school-classes/model';
import type { StudentRow } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { recentDays, studentFacts, telHref, type DayTone } from './model';
import { Initial, Tag } from './parts';

export type DetailTab = 'profile' | 'attendance';

const TABS = [
  { value: 'profile' as const, label: 'Profile', testID: 'student-tab-profile' },
  { value: 'attendance' as const, label: 'Attendance', testID: 'student-tab-attendance' },
];

/** Photo, name, "Class Nine A · Roll 12" and the tags; `onClose` adds the ✕ (wide screens). */
export function DetailsHeader({ s, onClose }: { s: StudentRow; onClose?: () => void }) {
  return (
    <View className="flex-row items-start gap-3.5">
      <Initial s={s} size="big" />
      <View className="min-w-0 flex-1 gap-1">
        <Text weight="semibold" accessibilityRole="header" className="text-xl leading-[26px]">
          {s.name}
        </Text>
        <Text className="text-sm leading-[19px] text-slate-600">
          {classSectionLabel(s.class, s.section)} · Roll {s.roll}
        </Text>
        <View className="flex-row flex-wrap gap-1.5">
          {!s.available ? <Tag big label="Left · TC given" tone="left" /> : null}
          {s.has_stipend ? <Tag big label="Stipend" tone="stipend" /> : null}
          {s.group && hasGroups(s.class) ? <Tag big label={s.group} tone="group" /> : null}
        </View>
      </View>
      {onClose ? (
        <Pressable
          testID="student-details-close"
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          className="h-10 w-10 items-center justify-center rounded-[10px] hover:bg-slate-100"
        >
          <Icon icon={XIcon} size={20} rawColor="#475569" />
        </Pressable>
      ) : null}
    </View>
  );
}

/** "Call father" and, when there is a number, "Call mother": phone links (phones only). */
export function CallButtons({ s }: { s: StudentRow }) {
  const calls = [
    s.father_phone ? { label: 'Call father', phone: s.father_phone, id: 'call-father' } : null,
    s.mother_phone ? { label: 'Call mother', phone: s.mother_phone, id: 'call-mother' } : null,
  ].filter((c): c is { label: string; phone: string; id: string } => c !== null);
  if (!calls.length) return null;
  return (
    <View className="flex-row gap-2">
      {calls.map((c) => (
        <Pressable
          key={c.id}
          testID={c.id}
          accessibilityRole="link"
          accessibilityLabel={`${c.label}, ${c.phone}`}
          onPress={() => void Linking.openURL(telHref(c.phone))}
          className="min-h-11 flex-1 flex-row items-center justify-center gap-2 rounded-[12px] border border-slate-300 bg-white active:bg-slate-50"
        >
          <Icon icon={Phone} size={16} rawColor="#0f172a" />
          <Text weight="semibold" className="text-sm">
            {c.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function DetailTabs({
  value,
  onChange,
}: {
  value: DetailTab;
  onChange: (t: DetailTab) => void;
}) {
  return (
    <SegmentedControl
      fill
      accessibilityLabel="Student details"
      segments={TABS}
      value={value}
      onChange={onChange}
      className="bg-slate-100"
    />
  );
}

/**
 * The facts, label left (112px phones, 120px wide) and value right. `fourthEditor` replaces the
 * 4th subject value for admins (senior classes), so it can still be changed from here.
 */
export function FactsList({
  s,
  subjectName,
  wide,
  fourthEditor,
}: {
  s: StudentRow;
  subjectName: (id: number) => string | null;
  wide?: boolean;
  fourthEditor?: ReactNode;
}) {
  return (
    <View testID="student-facts">
      {studentFacts(s, subjectName).map((f) => (
        <View
          key={f.label}
          className={cn(
            'flex-row items-center gap-3 border-b border-slate-100',
            wide ? 'py-[9px]' : 'py-2.5',
          )}
        >
          <Text
            className={cn('shrink-0 text-sm leading-5 text-slate-500', wide ? 'w-[120px]' : 'w-28')}
          >
            {f.label}
          </Text>
          <View className="min-w-0 flex-1">
            {f.label === '4th subject' && fourthEditor ? (
              fourthEditor
            ) : (
              <Text
                className={cn(
                  'text-[15px] leading-5',
                  /^(Not set|Not given)$/.test(f.value) && 'text-slate-500',
                )}
              >
                {f.value}
              </Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

const DOT: Record<DayTone, string> = { present: '#00a63e', absent: '#e7000b', ran: '#e17100' };
const PILL: Record<DayTone, string> = {
  present: 'bg-emerald-50 text-emerald-800',
  absent: 'bg-red-50 text-red-700',
  ran: 'bg-amber-100 text-amber-800',
};

/**
 * The month's attendance: month name with ‹ › (no later than this month), Present / Absent /
 * Ran away tiles and the marked days, newest first.
 */
export function AttendanceTab({
  studentId,
  year: sessionYear,
}: {
  studentId: number;
  year: number;
}) {
  const { student } = useApi();
  const { resolution } = useTenant();
  const now = new Date();
  const start =
    sessionYear === now.getFullYear()
      ? { month: now.getMonth(), year: sessionYear }
      : {
          month: sessionYear < now.getFullYear() ? 11 : now.getMonth(),
          year: Math.min(sessionYear, now.getFullYear()),
        };
  const [{ month, year }, setAt] = useState(start);
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'student-attendance', studentId, year, month),
    queryFn: ({ signal }) => student.attendanceOf({ studentId, month, year }, signal),
    placeholderData: keepPreviousData,
  });
  const atNow = year === now.getFullYear() && month === now.getMonth();
  const step = (d: number) => {
    const next = new Date(year, month + d, 1);
    setAt({ month: next.getMonth(), year: next.getFullYear() });
  };
  const stats = q.data?.stats;
  const days = q.data ? recentDays(q.data.records) : [];
  const tiles = [
    { label: 'Present', value: stats?.present, tone: 'present' as const },
    { label: 'Absent', value: stats?.absent, tone: 'absent' as const },
    { label: 'Ran away', value: stats?.runAwayed, tone: 'ran' as const },
  ];
  return (
    <View testID="student-attendance" className="gap-3 pt-1">
      <View className="flex-row items-center gap-2">
        <StepButton icon={ChevronLeft} label="Previous month" onPress={() => step(-1)} />
        <Text
          weight="semibold"
          accessibilityRole="header"
          className="flex-1 text-center text-[15px]"
        >
          {MONTHS[month]} {year}
        </Text>
        <StepButton
          icon={ChevronRight}
          label="Next month"
          disabled={atNow}
          onPress={() => step(1)}
        />
      </View>
      {q.isError && !q.data ? (
        <View className="items-center gap-2 py-6">
          <Text className="text-center text-sm text-slate-600">
            Couldn’t load attendance. Check the internet and try again.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void q.refetch()}
            className="min-h-11 justify-center rounded-[12px] border border-slate-300 px-4"
          >
            <Text weight="semibold" className="text-sm">
              Try again
            </Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View className="flex-row gap-2">
            {tiles.map((t) => (
              <View
                key={t.label}
                className="flex-1 rounded-[12px] border border-slate-200 px-2.5 py-2"
              >
                <View className="flex-row items-center gap-1.5">
                  <View className="h-2 w-2 rounded-full" style={{ backgroundColor: DOT[t.tone] }} />
                  <Text className="text-xs text-slate-500">{t.label}</Text>
                </View>
                {q.isPending ? (
                  <View className="py-1.5">
                    <Skeleton width={32} height={18} />
                  </View>
                ) : (
                  <Text weight="semibold" tabular className="text-[22px] leading-7">
                    {t.value ?? 0}
                  </Text>
                )}
              </View>
            ))}
          </View>
          <View>
            <Text
              weight="semibold"
              className="pb-1 text-xs uppercase tracking-wider text-slate-500"
            >
              Recent days
            </Text>
            {q.isPending ? null : days.length ? (
              days.map((d) => (
                <View
                  key={d.key}
                  className="min-h-11 flex-row items-center justify-between border-b border-slate-100"
                >
                  <Text className="text-[15px]">{d.day}</Text>
                  <View
                    className={cn(
                      'min-w-[84px] items-center rounded-full px-2.5 py-1',
                      PILL[d.tone].split(' ')[0],
                    )}
                  >
                    <Text
                      weight="semibold"
                      className={cn('text-[13px]', PILL[d.tone].split(' ')[1])}
                    >
                      {d.label}
                    </Text>
                  </View>
                </View>
              ))
            ) : (
              <Text className="py-4 text-sm text-slate-500">No attendance taken this month.</Text>
            )}
          </View>
        </>
      )}
    </View>
  );
}

function StepButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="h-10 w-10 items-center justify-center rounded-[10px] border border-slate-300 bg-white active:bg-slate-50"
    >
      <Icon icon={icon} size={16} rawColor={disabled ? '#cbd5e1' : '#0f172a'} />
    </Pressable>
  );
}

export type StudentAction = {
  id: 'certificate' | 'password' | 'tc' | 'back' | 'delete';
  label: string;
  hint: string;
  icon: LucideIcon;
  danger?: boolean;
};

/** The actions under More, in mockup order. Give TC turns into Bring back for left students. */
export function studentActions(s: StudentRow): StudentAction[] {
  return [
    {
      id: 'certificate',
      label: 'Generate certificate',
      hint: 'Testimonial or other certificate as a PDF',
      icon: Award,
    },
    {
      id: 'password',
      label: 'Make a new password',
      hint: 'The old one stops working',
      icon: KeyRound,
    },
    s.available
      ? {
          id: 'tc',
          label: 'Give TC',
          hint: 'Marks the student as left; attendance stops',
          icon: UserMinus,
        }
      : {
          id: 'back',
          label: 'Bring back to the class',
          hint: 'Undo the TC and list as studying',
          icon: Undo2,
        },
    {
      id: 'delete',
      label: 'Delete student',
      hint: 'Removes them and their records. Can’t be undone.',
      icon: Trash2,
      danger: true,
    },
  ];
}

/** One action row: 40px icon tile, label and hint. `tile` false is the compact wide menu row. */
export function ActionRow({
  a,
  onPress,
  tile = true,
  disabled,
  testID,
}: {
  a: Pick<StudentAction, 'label' | 'hint' | 'icon' | 'danger'> & { id: string };
  onPress: () => void;
  tile?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const fg = a.danger ? '#c10007' : '#0f172a';
  return (
    <Pressable
      testID={testID ?? `student-action-${a.id}`}
      accessibilityRole="menuitem"
      accessibilityHint={a.hint}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'flex-row items-center gap-3 rounded-[10px] hover:bg-slate-50 active:bg-slate-50',
        tile ? 'min-h-[60px] px-1 py-2' : 'min-h-[52px] px-2.5 py-1.5',
        disabled && 'opacity-50',
      )}
    >
      {tile ? (
        <View
          className={cn(
            'h-10 w-10 items-center justify-center rounded-[12px]',
            a.danger ? 'bg-red-50' : 'bg-slate-100',
          )}
        >
          <Icon icon={a.icon} size={20} rawColor={fg} />
        </View>
      ) : (
        <Icon icon={a.icon} size={18} rawColor={fg} />
      )}
      <View className="min-w-0 flex-1">
        <Text
          weight="semibold"
          className={cn(tile ? 'text-[15px]' : 'text-sm')}
          style={{ color: fg }}
        >
          {a.label}
        </Text>
        <Text className={cn('text-slate-500', tile ? 'text-[13px]' : 'text-xs')}>{a.hint}</Text>
      </View>
    </Pressable>
  );
}
