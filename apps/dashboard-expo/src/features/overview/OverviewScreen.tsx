/**
 * Admin home. One screen, two layouts:
 *
 * Phone (< 768): no page title (the navbar already says Dashboard), a greeting, "Needs you today",
 * a 4-up quick actions grid, today's KPIs (2x2), attendance for the last 7 days as bars, Coming up
 * and Latest notices.
 *
 * Tablet and laptop (>= 768): the greeting with the quick actions as buttons beside it, a KPI
 * strip of 4, then "Needs you today" (two columns from 680px of content) and the attendance chart
 * with a 7/15/30 day range; Coming up and Latest notices sit side by side, or in a right-hand
 * column (2/3 + 1/3) from 1030px of content.
 *
 * Data: GET /api/dashboard/overview, /attendance-summary?days, /attention (classes with no
 * attendance today, holiday, gallery photos waiting), plus the SMS balance, billing and today's fee
 * summary, which share their cache with those pages. A row of "Needs you today" shows only when
 * its source loaded and there is something to act on.
 */
import { PageWidth } from '@/components/layout/PageWidth';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, View, type LayoutChangeEvent } from 'react-native';
import {
  Banknote,
  Bell,
  CalendarCheck,
  Check,
  ChevronRight,
  CreditCard,
  Image,
  MessageSquare,
  Send,
  WifiOff,
} from '@/components/ui/icons';
import { Icon } from '@/components/ui/Icon';
import { ScrollView } from '@/components/ui/ScrollView';
import { ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { appConfig } from '@/config/env';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { ATTENDANCE_RANGES, type AttendanceRange } from '@/lib/api';
import { openFileUrl } from '@/lib/files/open-url';
import { cn } from '@/lib/utils';
import { linkProps } from '@/navigation/linkProps';
import type { NavHref } from '@/navigation/nav-items';
import { resolveFileUrl } from '@/tenant/branding';
import { useTheme } from '@/theme/ThemeProvider';
import { todayYmd } from '@/features/holidays/model';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { nextSchoolDay, offDaysText, useWeeklyOffDays } from '@/features/school/weekly-off';
import {
  useBillingSummary,
  useDashboardAttendance,
  useDashboardAttention,
  useDashboardOverview,
  useFeeSummaryToday,
  useSmsBalance,
  useSmsSettings,
} from './hooks';
import {
  buildKpis,
  buildNeeds,
  dateLine,
  dayParts,
  greeting,
  setupSteps,
  upcoming,
  weekAria,
  weekBars,
  type Kpi,
  type Need,
  type NeedTone,
  type SetupStep,
  type UpcomingItem,
  type WeekBar,
} from './model';

type IconType = typeof Bell;

const NEED_ICON: Record<Need['key'], IconType> = {
  attendance: CalendarCheck,
  sms: MessageSquare,
  subscription: CreditCard,
  gallery: Image,
};
// Tailwind v4 palette (tailwind.palette.js): tile background class + icon colour.
const TONE: Record<NeedTone, { tile: string; fg: string }> = {
  amber: { tile: 'bg-amber-100', fg: '#973c00' },
  red: { tile: 'bg-red-100', fg: '#c10007' },
  purple: { tile: 'bg-purple-100', fg: '#7e22ce' },
};
const OK_FG = '#006045';
const TODAY_PARTIAL = '#94a3b8';

const ACTIONS: { label: string; icon: IconType; to: NavHref; primary?: boolean }[] = [
  { label: 'Take attendance', icon: CalendarCheck, to: '/attendance', primary: true },
  { label: 'Collect fee', icon: Banknote, to: '/fees/collect' },
  { label: 'Post notice', icon: Bell, to: '/notices' },
  { label: 'Send SMS', icon: Send, to: '/sms' },
];

/* ------------------------------------------------------------------ pieces */

function Card({ children, className }: { children: ReactNode; className?: string }) {
  const { shadows } = useTheme();
  return (
    <View
      className={cn('border-border bg-card overflow-hidden rounded-xl border', className)}
      style={{ boxShadow: shadows.sm }}
    >
      {children}
    </View>
  );
}

function SectionTitle({
  title,
  wide,
  children,
}: {
  title: string;
  wide: boolean;
  children?: ReactNode;
}) {
  return (
    <View className="flex-row items-center justify-between gap-2">
      <Text
        accessibilityRole="header"
        weight="semibold"
        className={wide ? 'text-[17px] leading-6' : 'text-base leading-[22px]'}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function TextLink({ label, to, chevron }: { label: string; to: NavHref; chevron?: boolean }) {
  const router = useRouter();
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      accessibilityRole="link"
      {...linkProps(to, () => router.navigate(to))}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      hitSlop={8}
      className="min-h-8 flex-row items-center gap-0.5"
    >
      <Text
        size="sm"
        weight="medium"
        color={hovered ? 'foreground' : 'mutedForeground'}
        className="text-[13px]"
      >
        {label}
      </Text>
      {chevron ? (
        <Icon icon={ChevronRight} size={14} color={hovered ? 'foreground' : 'mutedForeground'} />
      ) : null}
    </Pressable>
  );
}

function Row({
  onPress,
  href,
  first,
  className,
  label,
  children,
  role = 'button',
}: {
  onPress?: () => void;
  href?: Parameters<typeof linkProps>[0];
  first: boolean;
  className?: string;
  label?: string;
  children: ReactNode;
  role?: 'button' | 'link';
}) {
  const inner = cn('flex-row items-center gap-3', !first && 'border-border border-t', className);
  if (!onPress) return <View className={inner}>{children}</View>;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      {...(href ? linkProps(href, onPress) : { onPress })}
      className={cn(inner, 'hover:bg-muted/50 active:bg-muted/60')}
    >
      {children}
    </Pressable>
  );
}

function Greeting({ now, sub, wide }: { now: Date; sub: string; wide: boolean }) {
  return (
    <View className="gap-0.5">
      <Text color="mutedForeground" className={wide ? 'text-sm' : 'text-[13px] leading-[18px]'}>
        {dateLine(now)}
      </Text>
      <Text
        accessibilityRole="header"
        weight="semibold"
        className={wide ? 'text-[28px] leading-[34px]' : 'text-2xl leading-[30px]'}
      >
        {greeting(now)}
      </Text>
      <Text
        color="mutedForeground"
        tabular
        className={wide ? 'text-sm' : 'text-[13px] leading-[18px]'}
      >
        {sub}
      </Text>
    </View>
  );
}

function NeedRow({
  need,
  first,
  leftBorder,
}: {
  need: Need;
  first: boolean;
  leftBorder?: boolean;
}) {
  const router = useRouter();
  const tone = TONE[need.tone];
  return (
    <Row
      first={first}
      href={need.href}
      onPress={() => router.navigate(need.href)}
      label={`${need.title}: ${need.count}, ${need.sub}`}
      className={cn('min-h-16 py-2.5 pl-4 pr-3.5', leftBorder && 'border-border border-l')}
    >
      <View className={cn('h-9 w-9 items-center justify-center rounded-[10px]', tone.tile)}>
        <Icon icon={NEED_ICON[need.key]} size={18} rawColor={tone.fg} />
      </View>
      <View className="min-w-0 flex-1">
        <Text weight="medium" numberOfLines={1} className="text-[15px] leading-5">
          {need.title}
        </Text>
        <Text color="mutedForeground" numberOfLines={1} className="text-[13px] leading-[17px]">
          {need.sub}
        </Text>
      </View>
      <Text
        weight="semibold"
        tabular
        className="text-[17px] leading-[22px]"
        style={need.tone === 'red' ? { color: tone.fg } : undefined}
      >
        {need.count}
      </Text>
      <Icon icon={ChevronRight} size={16} color="mutedForeground" />
    </Row>
  );
}

function NeedsCard({ needs, wide, twoCol }: { needs: Need[]; wide: boolean; twoCol: boolean }) {
  const badge = (
    <View className="bg-foreground h-[22px] min-w-[22px] items-center justify-center rounded-full px-[7px]">
      <Text size="xs" weight="semibold" color="background">
        {needs.length}
      </Text>
    </View>
  );
  if (!wide) {
    return (
      <View className="gap-2.5" accessibilityLabel="Needs you today">
        <View className="flex-row items-center gap-2">
          <Text accessibilityRole="header" weight="semibold" className="text-base leading-[22px]">
            Needs you today
          </Text>
          {badge}
        </View>
        <Card>
          {needs.map((n, i) => (
            <NeedRow key={n.key} need={n} first={i === 0} />
          ))}
        </Card>
      </View>
    );
  }
  return (
    <Card>
      <View className="border-border flex-row items-center gap-2 border-b px-4 py-3.5">
        <Text accessibilityRole="header" weight="semibold" className="text-[17px] leading-6">
          Needs you today
        </Text>
        {badge}
      </View>
      <View className="flex-row flex-wrap">
        {needs.map((n, i) => (
          <View key={n.key} className={twoCol ? 'w-1/2' : 'w-full'}>
            <NeedRow need={n} first={twoCol ? i < 2 : i === 0} leftBorder={twoCol && i % 2 === 1} />
          </View>
        ))}
      </View>
    </Card>
  );
}

function AllCaughtUp({
  classes,
  holiday,
  weeklyOff,
  wide,
}: {
  classes: number;
  holiday: string | null;
  weeklyOff: boolean;
  wide: boolean;
}) {
  return (
    <View
      accessibilityLabel="Needs you today"
      className={cn(
        'flex-row items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50',
        wide ? 'px-[18px] py-4' : 'p-3.5',
      )}
    >
      <View className="h-9 w-9 items-center justify-center rounded-full bg-emerald-100">
        <Icon icon={Check} size={18} rawColor={OK_FG} />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text weight="semibold" className="text-base leading-[22px]" style={{ color: OK_FG }}>
          All caught up
        </Text>
        <Text size="sm" style={{ color: '#004f3b' }}>
          {holiday
            ? `${holiday} today, and nothing is waiting for your review.`
            : weeklyOff
              ? 'Weekly off today, and nothing is waiting for your review.'
              : classes > 0
                ? `Attendance is in for all ${classes} classes and nothing is waiting for your review.`
                : 'Nothing is waiting for your review.'}
        </Text>
      </View>
    </View>
  );
}

/** Today is one of the school's weekly off days: no attendance is due. */
function NoSchoolToday({
  offDays,
  back,
  wide,
}: {
  offDays: readonly number[];
  back: string | null;
  wide: boolean;
}) {
  const plural = offDays.length > 1;
  return (
    <Card className={cn('flex-row items-center gap-3', wide ? 'px-[18px] py-4' : 'p-3.5')}>
      <View className="bg-muted h-9 w-9 items-center justify-center rounded-full">
        <Icon icon={CalendarCheck} size={18} color="mutedForeground" />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text weight="semibold" className="text-base leading-[22px]">
          No school today
        </Text>
        <Text size="sm" color="mutedForeground">
          {`${offDaysText(offDays)} ${plural ? 'are weekly off days' : 'is the weekly off day'}.`}
          {back ? ` Classes are back on ${back}.` : ''}
        </Text>
      </View>
      <TextLink label="Change" to="/holidays" />
    </Card>
  );
}

function SetupCard({ steps, wide }: { steps: SetupStep[]; wide: boolean }) {
  const router = useRouter();
  const done = steps.filter((s) => s.done).length;
  return (
    <View className="gap-2.5">
      <SectionTitle title="Set up your school" wide={wide}>
        <Text color="mutedForeground" className="text-[13px]">
          {done} of {steps.length} done
        </Text>
      </SectionTitle>
      <Card>
        <View className="bg-muted h-1">
          <View
            className="h-1 bg-emerald-600"
            style={{ width: `${(done / steps.length) * 100}%` }}
          />
        </View>
        {steps.map((s, i) => (
          <Row
            key={s.key}
            first={i === 0}
            label={`${s.title}: ${s.done ? 'done' : 'not done'}, ${s.sub}`}
            href={s.href ? (s.params ? { pathname: s.href, params: s.params } : s.href) : undefined}
            onPress={
              s.href
                ? () =>
                    router.navigate(s.params ? { pathname: s.href!, params: s.params } : s.href!)
                : undefined
            }
            className="min-h-[60px] py-2.5 pl-3.5 pr-3"
          >
            <View
              className={cn(
                'h-[26px] w-[26px] items-center justify-center rounded-full',
                s.done ? 'bg-emerald-700' : 'border-border border-2',
              )}
            >
              {s.done ? <Icon icon={Check} size={14} color="primaryForeground" /> : null}
            </View>
            <View className="min-w-0 flex-1">
              <Text
                weight="medium"
                color={s.done ? 'mutedForeground' : 'foreground'}
                className="text-[15px] leading-5"
              >
                {s.title}
              </Text>
              <Text color="mutedForeground" className="text-[13px] leading-[17px]">
                {s.sub}
              </Text>
            </View>
            {s.href ? <Icon icon={ChevronRight} size={16} color="mutedForeground" /> : null}
          </Row>
        ))}
      </Card>
    </View>
  );
}

function PhoneActions() {
  const router = useRouter();
  const { shadows } = useTheme();
  return (
    <View className="gap-2.5" accessibilityLabel="Quick actions">
      <SectionTitle title="Quick actions" wide={false} />
      <View className="flex-row gap-2">
        {ACTIONS.map((a) => (
          <Pressable
            key={a.label}
            accessibilityRole="button"
            {...linkProps(a.to, () => router.navigate(a.to))}
            className="border-border bg-card active:bg-muted/60 min-h-[84px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-1 py-2"
            style={{ boxShadow: shadows.sm }}
          >
            <View className="bg-muted h-9 w-9 items-center justify-center rounded-full">
              <Icon icon={a.icon} size={18} />
            </View>
            <Text size="xs" weight="medium" className="text-center leading-[15px]">
              {a.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function WideActions() {
  const router = useRouter();
  const { shadows } = useTheme();
  return (
    <View role="group" accessibilityLabel="Quick actions" className="flex-row flex-wrap gap-2">
      {ACTIONS.map((a) => (
        <Pressable
          key={a.label}
          accessibilityRole="button"
          {...linkProps(a.to, () => router.navigate(a.to))}
          className={cn(
            'h-10 flex-row items-center gap-2 rounded-lg border px-3.5',
            a.primary
              ? 'border-primary bg-primary hover:opacity-90'
              : 'border-border bg-card hover:bg-muted/50',
          )}
          style={{ boxShadow: shadows.sm }}
        >
          <Icon icon={a.icon} size={16} color={a.primary ? 'primaryForeground' : 'foreground'} />
          <Text size="sm" weight="medium" color={a.primary ? 'primaryForeground' : 'foreground'}>
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function KpiCell({
  kpi,
  className,
  wide,
  large,
}: {
  kpi: Kpi;
  className?: string;
  wide: boolean;
  large?: boolean;
}) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${kpi.label}: ${kpi.value}, ${kpi.hint}`}
      {...linkProps(kpi.href, () => router.navigate(kpi.href))}
      testID={`kpi-${kpi.key}`}
      className={cn('hover:bg-muted/50 active:bg-muted/60 items-start gap-px', className)}
    >
      <Text
        weight="medium"
        color="mutedForeground"
        className={wide ? 'text-[13px] leading-[18px]' : 'text-xs'}
      >
        {kpi.label}
      </Text>
      <Text
        weight="semibold"
        tabular
        numberOfLines={1}
        className={large ? 'text-[26px] leading-8' : 'text-[22px] leading-7'}
      >
        {kpi.value}
      </Text>
      <Text size="xs" color="mutedForeground" numberOfLines={1}>
        {kpi.hint}
      </Text>
    </Pressable>
  );
}

function PhoneKpis({ kpis }: { kpis: Kpi[] }) {
  const CELL = [
    '',
    'border-border border-l',
    'border-border border-t',
    'border-border border-l border-t',
  ];
  return (
    <View className="gap-2.5" accessibilityLabel="Today">
      <SectionTitle title="Today" wide={false} />
      <Card className="flex-row flex-wrap">
        {kpis.map((k, i) => (
          <KpiCell
            key={k.key}
            kpi={k}
            wide={false}
            className={cn('min-h-[86px] w-1/2 px-3.5 py-3', CELL[i])}
          />
        ))}
      </Card>
    </View>
  );
}

function WideKpis({ kpis, large }: { kpis: Kpi[]; large: boolean }) {
  const { shadows } = useTheme();
  return (
    <View
      accessibilityLabel="Today"
      testID="kpi-strip"
      className={cn('flex-row', large ? 'gap-4' : 'gap-3')}
    >
      {kpis.map((k) => (
        <View
          key={k.key}
          className="border-border bg-card min-w-0 flex-1 overflow-hidden rounded-xl border"
          style={{ boxShadow: shadows.sm }}
        >
          <KpiCell kpi={k} wide large={large} className={large ? 'px-4 py-3.5' : 'px-3.5 py-3'} />
        </View>
      ))}
    </View>
  );
}

/**
 * Bars for the attendance chart: present % per day, closed days (holiday or weekly off) as a grey
 * "Off" stub, school days with no records dashed, today lighter while partial.
 */
function Bars({
  bars,
  height,
  maxBar,
  todayPartial,
  showValues,
  labelEvery,
}: {
  bars: WeekBar[];
  height: number;
  maxBar: number;
  todayPartial: boolean;
  showValues: boolean;
  labelEvery: number;
}) {
  const { colors } = useTheme();
  const n = bars.length;
  const gap = n > 15 ? 4 : n > 7 ? 6 : 8;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={weekAria(bars)}
      className="flex-row items-end"
      style={{ height, gap }}
    >
      {bars.map((b, i) => {
        const off = b.off;
        const none = b.rate == null && !off;
        const empty = off || none;
        const showLabel = b.today || n <= 7 || (n - 1 - i) % labelEvery === 0;
        return (
          <View key={b.date} className="min-w-0 flex-1 items-center gap-1">
            {showValues ? (
              <Text
                weight="semibold"
                tabular
                color={empty ? 'mutedForeground' : 'foreground'}
                className="text-[11px] leading-[14px]"
              >
                {off ? 'Off' : none ? '—' : `${b.rate}%`}
              </Text>
            ) : null}
            <View
              className={cn(
                'w-full',
                none && 'border-border border border-dashed',
                off && 'bg-border',
              )}
              style={{
                maxWidth: 56,
                height: off ? 28 : none ? 20 : Math.round(b.level * maxBar) + 14,
                borderRadius: n > 15 ? 3 : 6,
                backgroundColor: off
                  ? undefined
                  : none
                    ? 'transparent'
                    : b.today && todayPartial
                      ? TODAY_PARTIAL
                      : colors.primary,
              }}
            />
            <Text
              weight={b.today ? 'semibold' : 'medium'}
              color={b.today ? 'foreground' : 'mutedForeground'}
              numberOfLines={1}
              className="text-[11px] leading-[14px]"
              style={{ opacity: showLabel ? 1 : 0 }}
            >
              {n <= 7 || b.today ? b.day : String(Number(b.date.slice(8, 10)))}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function NoAttendance() {
  const router = useRouter();
  return (
    <View className="border-border items-center justify-center gap-3 rounded-[10px] border border-dashed px-4 py-6">
      <Text size="sm" color="mutedForeground" className="text-center">
        Attendance hasn't been taken in this period yet.
      </Text>
      <Pressable
        accessibilityRole="button"
        {...linkProps('/attendance', () => router.navigate('/attendance'))}
        className="bg-primary h-10 flex-row items-center gap-2 rounded-lg px-3.5 active:opacity-90"
      >
        <Icon icon={CalendarCheck} size={16} color="primaryForeground" />
        <Text size="sm" weight="medium" color="primaryForeground">
          Take attendance
        </Text>
      </Pressable>
    </View>
  );
}

function RangeToggle({
  value,
  onChange,
}: {
  value: AttendanceRange;
  onChange: (r: AttendanceRange) => void;
}) {
  const { shadows } = useTheme();
  return (
    <View
      role="group"
      accessibilityLabel="Range"
      className="bg-muted flex-row gap-0.5 rounded-[9px] p-[3px]"
    >
      {ATTENDANCE_RANGES.map((r) => {
        const on = r === value;
        return (
          <Pressable
            key={r}
            accessibilityRole="button"
            aria-pressed={on}
            onPress={() => onChange(r)}
            testID={`range-${r}`}
            className={cn('h-[30px] justify-center rounded-[7px] px-3', on && 'bg-card')}
            style={on ? { boxShadow: shadows.sm } : undefined}
          >
            <Text
              weight={on ? 'semibold' : 'medium'}
              color={on ? 'foreground' : 'mutedForeground'}
              className="text-[13px]"
            >
              {r} days
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function UpcomingList({ items, wide }: { items: UpcomingItem[]; wide: boolean }) {
  const router = useRouter();
  if (items.length === 0) {
    return (
      <Text size="sm" color="mutedForeground" className="px-3.5 py-[18px]">
        No exams or events planned yet.
      </Text>
    );
  }
  return (
    <>
      {items.map((u, i) => {
        const d = dayParts(u.date);
        return (
          <Row
            key={u.key}
            first={i === 0}
            role="link"
            href={u.href}
            onPress={() => router.navigate(u.href)}
            className={cn('min-h-16 py-2.5', wide ? 'px-4' : 'px-3.5')}
          >
            <View className="border-border w-11 items-center rounded-lg border py-1">
              <Text weight="semibold" color="mutedForeground" className="text-[10px] leading-3">
                {d.mon}
              </Text>
              <Text weight="bold" tabular className="text-[17px] leading-5">
                {d.dd}
              </Text>
            </View>
            <View className="min-w-0 flex-1">
              <Text weight="medium" numberOfLines={1} className="text-[15px] leading-5">
                {u.title}
              </Text>
              {u.sub ? (
                <Text
                  color="mutedForeground"
                  numberOfLines={1}
                  className="text-[13px] leading-[17px]"
                >
                  {u.sub}
                </Text>
              ) : null}
            </View>
            {u.chip ? (
              <View className="rounded-full bg-emerald-100 px-2 py-0.5">
                <Text size="xs" weight="semibold" style={{ color: '#007a55' }}>
                  {u.chip}
                </Text>
              </View>
            ) : null}
          </Row>
        );
      })}
    </>
  );
}

function NoticeList({
  notices,
  wide,
}: {
  notices: { id: number; title: string; date: string; url: string | null }[];
  wide: boolean;
}) {
  if (notices.length === 0) {
    return (
      <Text size="sm" color="mutedForeground" className="px-3.5 py-[18px]">
        No notices posted yet.
      </Text>
    );
  }
  return (
    <>
      {notices.map((n, i) => {
        const url = resolveFileUrl(n.url, appConfig.cdnUrl);
        return (
          <Row
            key={n.id}
            first={i === 0}
            role="link"
            onPress={url ? () => void openFileUrl(url) : undefined}
            className={cn('min-h-[52px] py-2.5', wide ? 'px-4' : 'px-3.5')}
          >
            <Text
              weight="medium"
              numberOfLines={1}
              className="min-w-0 flex-1 text-[15px] leading-5"
            >
              {n.title}
            </Text>
            <Text size="xs" color="mutedForeground" tabular>
              {dayParts(n.date).short}
            </Text>
          </Row>
        );
      })}
    </>
  );
}

function WideListCard({
  title,
  link,
  to,
  children,
  className,
}: {
  title: string;
  link: string;
  to: NavHref;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <View className="border-border flex-row items-center justify-between border-b px-4 py-3">
        <Text accessibilityRole="header" weight="semibold" className="text-[17px] leading-6">
          {title}
        </Text>
        <TextLink label={link} to={to} />
      </View>
      {children}
    </Card>
  );
}

function OfflineBanner({ at, onRetry }: { at: number; onRetry: () => void }) {
  const time = new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return (
    <View
      role="alert"
      testID="overview-offline"
      className="flex-row items-center gap-2.5 border-b border-amber-200 bg-amber-50 py-2 pl-3.5 pr-3"
    >
      <Icon icon={WifiOff} size={18} rawColor="#973c00" />
      <Text size="sm" className="flex-1 text-[13px]" style={{ color: '#973c00' }}>
        Couldn't refresh. Showing figures from {time}.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        className="bg-card min-h-9 justify-center rounded-[10px] border border-amber-200 px-3"
      >
        <Text weight="semibold" className="text-[13px]" style={{ color: '#973c00' }}>
          Retry
        </Text>
      </Pressable>
    </View>
  );
}

function LoadingSkeleton({ wide }: { wide: boolean }) {
  return (
    <View
      className="gap-5"
      testID="overview-loading"
      aria-busy
      accessibilityLabel="Loading dashboard"
    >
      <View className="gap-2">
        <Skeleton width={150} height={12} className="rounded-md" />
        <Skeleton width={190} height={24} className="rounded-lg" />
        <Skeleton width={170} height={12} className="rounded-md" />
      </View>
      {wide ? <Skeleton height={88} className="rounded-xl" /> : null}
      <Skeleton height={wide ? 140 : 200} className="rounded-xl" />
      {wide ? null : (
        <View className="flex-row gap-2">
          {[0, 1, 2, 3].map((i) => (
            <View key={i} className="flex-1">
              <Skeleton height={84} className="rounded-xl" />
            </View>
          ))}
        </View>
      )}
      <Skeleton height={176} className="rounded-xl" />
    </View>
  );
}

/* ------------------------------------------------------------------ screen */

export function OverviewScreen() {
  const wide = useBreakpoint() === 'desktop';
  // Window width >= 1024 (sidebar shown): roomier padding and larger KPI figures, as in the mockup.
  const lg = useMinWidth('lg');
  const [days, setDays] = useState<AttendanceRange>(7);
  const [cw, setCw] = useState(0);
  const [today] = useState(() => todayYmd());
  const now = new Date();
  const { days: offDays } = useWeeklyOffDays();

  const overview = useDashboardOverview();
  const series = useDashboardAttendance(wide ? days : 7);
  const attention = useDashboardAttention();
  const sms = useSmsBalance();
  const schoolClasses = useSchoolClasses();
  const needsSetup = overview.data?.quickStats.students === 0;
  const smsSettings = useSmsSettings(needsSetup);
  const billing = useBillingSummary();
  const fees = useFeeSummaryToday(today);

  const queries = [
    overview,
    series,
    attention,
    sms,
    billing,
    fees,
    smsSettings,
    schoolClasses.query,
  ];
  const refreshing = queries.some((q) => q.isRefetching);
  const onRefresh = () => queries.forEach((q) => void q.refetch());
  const onLayout = (e: LayoutChangeEvent) => setCw(Math.round(e.nativeEvent.layout.width));

  // Columns follow the page column's width (window minus rail or sidebar), as in the mockup:
  // 768 tablet with the rail is 696 wide, so needs and the two lists sit two across.
  const pad = wide ? (lg ? 32 : 24) : 16;
  const twoUp = cw >= 680;
  const split = cw >= 1030;

  // The "couldn't refresh" strip stays pinned above the scrolling page.
  const frame = (body: ReactNode, top?: ReactNode) => (
    <View className="bg-background flex-1">
      {top}
      <ScrollView
        className="flex-1"
        onLayout={onLayout}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ padding: pad, paddingBottom: wide ? pad : 24 }}
      >
        <PageWidth style={{ gap: wide ? 24 : 20 }}>{body}</PageWidth>
      </ScrollView>
    </View>
  );

  if (overview.isPending) return frame(<LoadingSkeleton wide={wide} />);
  if (overview.isError && !overview.data) {
    return (
      <ErrorState
        title="Couldn't load the dashboard"
        message={overview.error.message}
        onRetry={() => void overview.refetch()}
      />
    );
  }

  const data = overview.data;
  const points = series.data ?? [];
  const att = attention.data ?? null;
  const needs = buildNeeds({ attention: att, sms: sms.data, billing: billing.data });
  const setup = setupSteps(data, {
    classes: schoolClasses.query.data,
    sms: smsSettings.data,
  });
  const kpis = buildKpis({
    series: points,
    today,
    attention: att,
    feeToday: fees.data?.today ?? null,
    feeMonth: fees.data?.month ?? null,
    overview: data,
    nextSchoolDay: nextSchoolDay(today, offDays),
  });
  const chartBars = weekBars(points, today, wide ? days : 7);
  const hasAttendance = chartBars.some((b) => b.rate != null);
  const todayPartial = !!att && att.attendance.missing.length > 0;
  const recorded = chartBars.filter((b) => b.rate != null);
  const avg = recorded.length
    ? Math.round((recorded.reduce((s, b) => s + (b.rate ?? 0), 0) / recorded.length) * 10) / 10
    : null;
  const coming = upcoming(data, now, wide ? 4 : 3);
  const notices = data.announcements.slice(0, 3);
  const { students, teachers } = data.quickStats;
  const sub =
    students > 0
      ? `${students.toLocaleString('en-US')} students · ${teachers.toLocaleString('en-US')} teachers`
      : 'No students added yet';
  const stale = overview.isRefetchError ? (
    <OfflineBanner at={overview.dataUpdatedAt} onRetry={onRefresh} />
  ) : null;

  // Waits for the attention call before choosing between the list and "All caught up".
  const needsList = setup ? (
    <SetupCard steps={setup} wide={wide} />
  ) : needs.length > 0 ? (
    <NeedsCard needs={needs} wide={wide} twoCol={twoUp} />
  ) : attention.isSuccess ? (
    <AllCaughtUp
      classes={att?.attendance.classes ?? 0}
      holiday={att?.holiday ?? null}
      weeklyOff={!!att?.weeklyOff}
      wide={wide}
    />
  ) : null;
  const needsBlock =
    att?.weeklyOff && !att.holiday ? (
      <View style={{ gap: wide ? 16 : 12 }}>
        <NoSchoolToday offDays={offDays} back={nextSchoolDay(today, offDays)} wide={wide} />
        {needsList}
      </View>
    ) : (
      needsList
    );

  if (!wide) {
    return frame(
      <>
        <Greeting now={now} sub={sub} wide={false} />
        {needsBlock}
        <PhoneActions />
        <PhoneKpis kpis={kpis} />
        <Card className="gap-3.5 p-3.5">
          <SectionTitle title="Attendance, last 7 days" wide={false}>
            <TextLink label="Details" to="/attendance" chevron />
          </SectionTitle>
          {hasAttendance || series.isPending ? (
            <Bars
              bars={chartBars}
              height={118}
              maxBar={72}
              todayPartial={todayPartial}
              showValues
              labelEvery={1}
            />
          ) : (
            <NoAttendance />
          )}
          {hasAttendance ? (
            <View className="flex-row flex-wrap gap-4">
              <Legend swatch="bg-primary" label="Present" />
              <Legend swatch="bg-border" label="Off day" />
              <Legend dashed label="No records" />
            </View>
          ) : null}
        </Card>
        <View className="gap-2.5">
          <SectionTitle title="Coming up" wide={false}>
            <TextLink label="All events" to="/events" />
          </SectionTitle>
          <Card>
            <UpcomingList items={coming} wide={false} />
          </Card>
        </View>
        <View className="gap-2.5">
          <SectionTitle title="Latest notices" wide={false}>
            <TextLink label="All notices" to="/notices" />
          </SectionTitle>
          <Card>
            <NoticeList notices={notices} wide={false} />
          </Card>
        </View>
      </>,
      stale,
    );
  }

  const chart = (
    <Card className="gap-4 p-4">
      <View className="flex-row flex-wrap items-center justify-between gap-2.5">
        <View>
          <Text accessibilityRole="header" weight="semibold" className="text-[17px] leading-6">
            Attendance
          </Text>
          <Text color="mutedForeground" className="text-[13px] leading-[18px]">
            {avg == null
              ? `No records in the last ${days} days`
              : `Average ${avg}% present over the last ${days} days`}
          </Text>
        </View>
        <RangeToggle value={days} onChange={setDays} />
      </View>
      {hasAttendance || series.isPending ? (
        <View className={series.isFetching ? 'opacity-60' : undefined}>
          <Bars
            bars={chartBars}
            height={172}
            maxBar={118}
            todayPartial={todayPartial}
            showValues={days === 7}
            labelEvery={days === 30 ? 7 : 2}
          />
        </View>
      ) : (
        <NoAttendance />
      )}
      <View className="flex-row flex-wrap gap-4">
        <Legend swatch="bg-primary" label="Present" />
        <Legend swatchColor={TODAY_PARTIAL} label="Today so far" />
        <Legend swatch="bg-border" label="Off day" />
        <Legend dashed label="No records" />
      </View>
    </Card>
  );

  const lists = (
    <View className={cn('items-start gap-6', twoUp && !split ? 'flex-row' : 'flex-col')}>
      <WideListCard
        title="Coming up"
        link="All events"
        to="/events"
        className={cn('w-full', twoUp && !split && 'flex-1')}
      >
        <UpcomingList items={coming} wide />
      </WideListCard>
      <WideListCard
        title="Latest notices"
        link="All notices"
        to="/notices"
        className={cn('w-full', twoUp && !split && 'flex-1')}
      >
        <NoticeList notices={notices} wide />
      </WideListCard>
    </View>
  );

  return frame(
    <>
      <View className="flex-row flex-wrap items-end justify-between gap-4">
        <Greeting now={now} sub={sub} wide />
        <WideActions />
      </View>
      <WideKpis kpis={kpis} large={lg} />
      {split ? (
        <View className="flex-row items-start gap-6">
          <View className="min-w-0 gap-6" style={{ flex: 2 }}>
            {needsBlock}
            {chart}
          </View>
          <View className="min-w-0" style={{ flex: 1 }}>
            {lists}
          </View>
        </View>
      ) : (
        <>
          {needsBlock}
          {chart}
          {lists}
        </>
      )}
    </>,
    stale,
  );
}

function Legend({
  label,
  swatch,
  swatchColor,
  dashed,
}: {
  label: string;
  swatch?: string;
  swatchColor?: string;
  dashed?: boolean;
}) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View
        className={cn(
          'h-2.5 w-2.5 rounded-[3px]',
          swatch,
          dashed && 'border-muted-foreground border border-dashed',
        )}
        style={swatchColor ? { backgroundColor: swatchColor } : undefined}
      />
      <Text size="xs" color="mutedForeground">
        {label}
      </Text>
    </View>
  );
}
