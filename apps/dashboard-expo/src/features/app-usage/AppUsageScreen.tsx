/**
 * Platform App usage (mockup "Super admin panel redesign 2"): one row of filters, four numbers,
 * people per day beside by school, the phones (role, version, busy hours), who can't open the
 * app with the link to send them, who used it, then who comes back, new and unused phones.
 *
 * Laptops put cards side by side; phones and tablets stack them. A person opens in a dialog
 * (a bottom sheet on phones). Names show to super admins only (the endpoint is super-admin only).
 */
import { usePageState } from '@/navigation/page-memory';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { LoadingState } from '@/components/ui/states';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import {
  AlertCircle,
  ArrowUp,
  Ban,
  Check,
  Copy,
  Download,
  Share2,
  XIcon,
  type LucideIcon,
} from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { usePlatformKey } from '@/features/platform/ui';
import { SegPick } from '@/features/sms/look';
import { FilterSelect, TableRow, type Col } from '@/features/finance/kit';
import { Card as PlainCard, DOT, StateMessage } from '@/features/platform/kit';
import { FilterRow, Head, Note, PlatformPage, Tiles } from '@/features/platform/look';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import {
  DEFAULT_FILTERS,
  type AppDayUser,
  type AppSearchHit,
  type AppUsageFilters,
  type AppUserDetail,
  type AppPhoneFilter,
  type AppUsagePerson,
  type AppUsageSummary,
} from '@/lib/api/app-usage';
import { cn } from '@/lib/utils';
import { usePlatformApi } from '@/session/ApiProvider';
import { useTheme } from '@/theme/ThemeProvider';
import {
  axisOf,
  barLabel,
  chartBars,
  dayTitle,
  duration,
  initials,
  installAnswer,
  installedWhen,
  isFirstDay,
  lastUsed,
  personFacts,
  personSub,
  shortDate,
  statusBox,
  statusRows,
  unknownNote,
  updatedAgo,
  peopleAnswer,
  versionAnswer,
  type StatusRow,
} from './model';

const STAMP_TICK_MS = 30_000;
const SCHOOL_DAY = '#2563eb';
const OFF_DAY = '#93b4f5';
/** Native has no clipboard package: the share sheet offers Copy, WhatsApp and Messages. */
const CAN_COPY = Platform.OS === 'web';

// ---------------------------------------------------------------- small parts

function Card({
  children,
  wide,
  className,
  tone = 'plain',
  testID,
}: {
  children: ReactNode;
  wide: boolean;
  className?: string;
  tone?: 'plain' | 'red';
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      className={cn(
        // grow: cards side by side end on the same line.
        'grow overflow-hidden rounded-[12px] border bg-white',
        tone === 'red' ? 'border-red-200' : 'border-slate-200',
        wide ? 'p-5' : 'p-4',
        className,
      )}
    >
      {children}
    </View>
  );
}

function CardHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <View className="flex-row items-start justify-between gap-3">
      <View className="min-w-0 flex-1">
        <Text weight="semibold" accessibilityRole="header" className="text-[16px] leading-6">
          {title}
        </Text>
        {sub ? <Text className="text-[13px] leading-[18px] text-slate-500">{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

function Muted({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Text className={cn('text-[14px] text-slate-500 dark:text-slate-400', className)}>
      {children}
    </Text>
  );
}

/** A thin rounded track filled to `share` (0..1). */
function Track({
  share,
  className,
  fill = 'bg-blue-600',
  track = 'bg-slate-100 dark:bg-slate-800',
}: {
  share: number;
  className?: string;
  fill?: string;
  track?: string;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn('h-2 flex-row overflow-hidden rounded-full', track, className)}
    >
      <View
        className={cn('h-full rounded-full', fill)}
        style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }}
      />
    </View>
  );
}

/** Several parts side by side with 3px gaps (role split, version split). */
function SplitBar({ parts }: { parts: { share: number; className: string }[] }) {
  const shown = parts.filter((p) => p.share > 0);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="h-3 flex-row gap-[3px] overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
    >
      {shown.map((p, i) => (
        <View
          key={i}
          className={cn('h-full', p.className)}
          style={{ flexGrow: p.share, flexBasis: 0 }}
        />
      ))}
    </View>
  );
}

function Avatar({ name, tone, size = 40 }: { name: string; tone: 'blue' | 'red'; size?: number }) {
  return (
    <View
      className={cn(
        'shrink-0 items-center justify-center rounded-full',
        tone === 'red' ? 'bg-red-50 dark:bg-red-950' : 'bg-blue-50 dark:bg-blue-950',
      )}
      style={{ width: size, height: size }}
    >
      <Text
        weight="semibold"
        className={cn(
          size >= 52 ? 'text-[17px]' : size >= 48 ? 'text-[16px]' : 'text-[14px]',
          tone === 'red' ? 'text-red-800 dark:text-red-300' : 'text-blue-800 dark:text-blue-300',
        )}
      >
        {initials(name)}
      </Text>
    </View>
  );
}

function PersonRow({
  p,
  right,
  tone,
  first,
  wide,
  onPress,
  tall,
  testID,
}: {
  p: AppUsagePerson;
  /** false: the 60px rows of the laptop "can't open" card. */
  tall?: boolean;
  right: string;
  tone: 'blue' | 'red';
  first?: boolean;
  wide: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${p.name}, ${personSub(p)}, ${right}`}
      onPress={onPress}
      testID={testID}
      className={cn(
        tall === false ? 'min-h-[60px]' : 'min-h-16',
        'flex-row items-center py-2',
        wide
          ? 'hover:bg-accent active:bg-accent -mx-2 gap-3.5 rounded-[10px] px-2'
          : 'active:bg-accent gap-3',
        !first && 'border-t border-slate-100 dark:border-slate-800',
      )}
    >
      <Avatar name={p.name} tone={tone} />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text weight="medium" numberOfLines={1} className="text-[16px]">
          {p.name}
        </Text>
        <Muted>{personSub(p)}</Muted>
      </View>
      <Muted>{right}</Muted>
    </Pressable>
  );
}

function DarkButton({
  label,
  icon,
  onPress,
  className,
  testID,
}: {
  label: string;
  icon?: LucideIcon;
  onPress: () => void;
  className?: string;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      testID={testID}
      className={cn(
        'bg-primary hover:bg-primary/90 active:bg-primary/90 flex-row items-center justify-center gap-2 rounded-[10px]',
        className,
      )}
    >
      {icon ? <Icon icon={icon} size={18} color="primaryForeground" /> : null}
      <Text weight="semibold" color="primaryForeground" className="text-[16px]">
        {label}
      </Text>
    </Pressable>
  );
}

function LinkButton({
  label,
  onPress,
  className,
  testID,
}: {
  label: string;
  onPress: () => void;
  className?: string;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      testID={testID}
      className={cn('items-center justify-center', className)}
    >
      <Text weight="semibold" className="text-[15px] text-blue-600 dark:text-blue-400">
        {label}
      </Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------- tiles

function UsageTiles({ s }: { s: AppUsageSummary }) {
  const first = isFirstDay(s);
  const people = s.schools.reduce((n, x) => n + x.people, 0);
  const cantOpen = s.totals.cantOpen;
  return (
    <Tiles
      testID="app-usage-tiles"
      tiles={[
        {
          label: 'People this week',
          value: s.retention.thisWeek.toLocaleString(),
          sub: people ? `of ${people.toLocaleString()} people` : undefined,
        },
        {
          label: 'Used it today',
          value: s.totals.peopleToday.toLocaleString(),
          sub: s.days.at(-1)?.off
            ? 'Weekly off day'
            : `${s.totals.appToday} on the app, ${s.totals.webToday} on the website`,
        },
        {
          label: 'Phones with the app',
          value: s.totals.phones.toLocaleString(),
          sub: first
            ? 'New ones are counted from today'
            : `${s.totals.newThisMonth} new this month`,
        },
        {
          label: "Can't open the app",
          value: first ? 'Soon' : cantOpen.toLocaleString(),
          sub: first
            ? 'Shows once they open it'
            : cantOpen
              ? 'See who, and send them the link'
              : 'Everyone can open it',
          dot: cantOpen && !first ? DOT.red : undefined,
        },
      ]}
    />
  );
}

// ---------------------------------------------------------------- section 1

const Key = ({ color, label }: { color: string; label: string }) => (
  <View className="flex-row items-center gap-1.5">
    <View className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
    <Text className="text-[13px] text-slate-500">{label}</Text>
  </View>
);

/** People per day. Pressing a bar picks the day that "Who used it" lists. */
function UseChart({
  s,
  wide,
  day,
  onDay,
}: {
  s: AppUsageSummary;
  wide: boolean;
  day: string;
  onDay: (day: string) => void;
}) {
  const { bars } = useMemo(() => chartBars(s), [s]);
  const { top, ticks } = axisOf(Math.max(0, ...bars.map((b) => b.people ?? 0)));
  const [hover, setHover] = useState<number | null>(null);
  const cur =
    hover ??
    Math.max(
      0,
      bars.findIndex((b) => b.day === day),
    );
  const picked = bars[cur];
  const label = picked ? barLabel(picked, s.today) : null;
  const labels = bars.filter((_, i) => i % Math.ceil(bars.length / 4) === 0);
  return (
    <Card wide={wide} className="gap-4" testID="app-usage-chart">
      <CardHead title="People per day" sub={peopleAnswer(s)} />
      {label ? (
        <Text tabular className="text-[14px] leading-5 text-slate-700">
          <Text weight="semibold" className="text-[14px]">
            {label.title}
          </Text>
          {` · ${label.value}`}
        </Text>
      ) : null}
      <View>
        <View className="mt-2" style={{ height: wide ? 230 : 160, marginLeft: 44 }}>
          {ticks.map((t) => (
            <View
              key={t}
              pointerEvents="none"
              className="absolute left-0 right-0 border-t border-slate-200"
              style={{ bottom: `${(t / top) * 100}%` }}
            >
              <Text
                tabular
                className="absolute text-right text-[13px] leading-[18px] text-slate-500"
                style={{ width: 36, left: -44, top: -10 }}
              >
                {t.toLocaleString()}
              </Text>
            </View>
          ))}
          <View
            role="group"
            aria-label="People per day. Choose a bar for its number."
            className="absolute inset-0 flex-row items-end"
            style={{ gap: bars.length > 31 ? 1 : wide ? 4 : 2 }}
          >
            {bars.map((b, i) => (
              <Pressable
                key={b.day}
                accessibilityRole="button"
                accessibilityLabel={b.aria}
                accessibilityState={{ selected: b.day === day }}
                onPress={() => onDay(b.day)}
                onHoverIn={() => setHover(i)}
                onHoverOut={() => setHover(null)}
                className="h-full min-w-0 flex-1 justify-end"
                testID={`app-usage-bar-${b.day}`}
              >
                <View
                  className="w-full rounded-t-[4px]"
                  style={{
                    height: `${((b.people ?? 0) / top) * 100}%`,
                    backgroundColor: i === cur ? '#1e3a8a' : b.off ? OFF_DAY : SCHOOL_DAY,
                  }}
                />
              </Pressable>
            ))}
          </View>
        </View>
        <View className="mt-1.5 flex-row justify-between gap-2" style={{ marginLeft: 44 }}>
          {labels.map((b) => (
            <Text key={b.day} className="text-[13px] text-slate-500">
              {shortDate(b.day)}
            </Text>
          ))}
          <Text className="text-[13px] text-slate-500">Today</Text>
        </View>
      </View>
      <View className="flex-row flex-wrap gap-x-5 gap-y-1">
        <Key color={SCHOOL_DAY} label="School day" />
        <Key color={OFF_DAY} label="Friday and Saturday" />
      </View>
    </Card>
  );
}

export interface UserRef {
  role: string;
  id: number;
}

const PEOPLE_COLS: readonly Col[] = [
  { label: 'Name', w: 28 },
  { label: 'Role', w: 14 },
  { label: 'School', w: 28 },
  { label: 'Used', w: 17 },
  { label: 'Active time', w: 13, right: true },
];
const PEOPLE_PAGE = 10;

/** Everyone active on the day picked in the chart, a page at a time; a name opens the person. */
function WhoUsed({
  s,
  day,
  filters,
  table,
  onUser,
}: {
  s: AppUsageSummary;
  day: string;
  filters: AppUsageFilters;
  table: boolean;
  onUser: (u: UserRef) => void;
}) {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const dayQ = useQuery({
    queryKey: key('app-usage', 'day', day, filters),
    queryFn: ({ signal }) => platform.appDay(day, filters, signal),
    enabled: day !== s.today,
    staleTime: 5 * 60_000,
  });
  const users: AppDayUser[] | undefined = day === s.today ? s.todayUsers : dayQ.data;
  const total = users?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / PEOPLE_PAGE));
  const [at, setAt] = useState({ day, page: 0 });
  // Another day, or a shorter list after a refresh, never leaves an empty page.
  const page = at.day === day ? Math.min(at.page, pages - 1) : 0;
  const from = page * PEOPLE_PAGE;
  const shown = users?.slice(from, from + PEOPLE_PAGE) ?? [];
  const used = (u: AppDayUser) =>
    [u.app ? 'App' : null, u.web ? 'Website' : null].filter(Boolean).join(' and ');
  return (
    <View className="rounded-[12px] border border-slate-200 bg-white" testID="app-usage-day-users">
      <View
        className={cn('gap-3 border-b border-slate-100', table ? 'flex-row px-5 py-3' : 'p-4')}
        // The search results drop over the rows below.
        style={{ zIndex: 1 }}
      >
        <View className={table ? 'min-w-0 flex-1' : undefined}>
          <CardHead
            title="Who used it"
            sub={`${dayTitle(day, s.today)}. Pick another day in the chart.`}
          />
        </View>
        <View className={table ? 'w-[300px]' : undefined}>
          <SearchBox filters={filters} onUser={onUser} />
        </View>
      </View>
      {!users ? (
        <Muted className="px-5 py-6">
          {dayQ.isError ? "Couldn't load the names. Pick the day again." : 'Loading names…'}
        </Muted>
      ) : total === 0 ? (
        <Muted className="px-5 py-6">No one used it that day.</Muted>
      ) : (
        <>
          {table ? <Head cols={PEOPLE_COLS} /> : null}
          {shown.map((u, i) => {
            const open = () => onUser({ role: u.userRole, id: u.userId });
            const id = `${u.userRole}:${u.userId}`;
            return table ? (
              <TableRow
                key={id}
                cols={PEOPLE_COLS}
                height={52}
                button
                onPress={open}
                cells={[
                  <Text key="n" weight="semibold" className="text-[14px] leading-5">
                    {u.name}
                  </Text>,
                  u.role,
                  u.school,
                  used(u),
                  u.minutes ? duration(u.minutes) : '–',
                ]}
              />
            ) : (
              <Pressable
                key={id}
                accessibilityRole="button"
                onPress={open}
                className={cn(
                  'min-h-14 flex-row items-center justify-between gap-3 px-4 py-2 active:bg-slate-50',
                  i > 0 && 'border-t border-slate-100',
                )}
              >
                <View className="min-w-0 flex-1">
                  <Text weight="semibold" className="text-[15px] leading-5">
                    {u.name}
                  </Text>
                  <Text className="text-[13px] leading-[18px] text-slate-500">
                    {[u.role, u.school].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text className="text-[13px] text-slate-500">
                  {u.minutes ? duration(u.minutes) : used(u)}
                </Text>
              </Pressable>
            );
          })}
          <View className="flex-row items-center gap-2 border-t border-slate-200 px-5 py-3">
            <Text tabular className="min-w-0 flex-1 text-[14px] text-slate-500">
              {`${from + 1} to ${from + shown.length} of ${total.toLocaleString()} ${total === 1 ? 'person' : 'people'}`}
            </Text>
            <Button
              variant="outline"
              label="Previous"
              disabled={page === 0}
              onPress={() => setAt({ day, page: page - 1 })}
            />
            <Button
              variant="outline"
              label="Next"
              disabled={page >= pages - 1}
              onPress={() => setAt({ day, page: page + 1 })}
            />
          </View>
        </>
      )}
    </View>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Dhaka',
  });

function SessionList({
  sessions,
  limit,
  onSignOut,
}: {
  sessions: AppUserDetail['sessions'];
  limit?: number;
  onSignOut?: (familyId: string) => void;
}) {
  const shown = limit ? sessions.slice(0, limit) : sessions;
  const [ask, setAsk] = useState<string | null>(null);
  return (
    <View className="gap-2.5">
      <Text weight="semibold" className="text-[15px]">
        Sessions
      </Text>
      {shown.length === 0 ? (
        <Muted>No sign-ins on record.</Muted>
      ) : (
        shown.map((x, i) => (
          <View
            key={`${x.signedInAt}-${i}`}
            className="gap-0.5 border-t border-slate-100 pt-2.5 dark:border-slate-800"
          >
            <View className="flex-row justify-between gap-3">
              <Text weight="medium" className="shrink text-[14px]">
                {`${x.client}${x.device ? ` · ${x.device}` : ''}`}
              </Text>
              <Text className={cn('text-[13px]', x.active ? 'text-green-600' : 'text-slate-400')}>
                {x.active ? 'Signed in' : 'Expired'}
              </Text>
            </View>
            <Text className="text-[13px] text-slate-500">{`Last used ${when(x.lastUsedAt)}`}</Text>
            {x.location || x.ip ? (
              <Text className="text-[13px] text-slate-500">
                {[x.location, x.ip].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
            {x.unrecognised ? (
              <Text weight="medium" className="text-[13px] text-amber-600">
                Unrecognised phone: not one of their installs
              </Text>
            ) : null}
            {onSignOut && x.active ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (ask === x.familyId) {
                    setAsk(null);
                    onSignOut(x.familyId);
                  } else setAsk(x.familyId);
                }}
                className="self-start pt-1"
              >
                <Text weight="medium" className="text-[13px] text-red-600">
                  {ask === x.familyId ? 'Tap again to sign this session out' : 'Sign out'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ))
      )}
    </View>
  );
}

function useUserDetail(role: string | undefined, id: number | undefined, enabled: boolean) {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  return useQuery({
    queryKey: key('app-usage', 'user', role ?? '', id ?? 0),
    queryFn: ({ signal }) => platform.appUser(role!, id!, signal),
    enabled: enabled && !!role && !!id,
    staleTime: 60_000,
  });
}

/** One person: current info and their sign-in sessions. */
function UserDialog({
  user,
  today,
  onClose,
}: {
  user: UserRef | null;
  today: string;
  onClose: () => void;
}) {
  const q = useUserDetail(user?.role, user?.id, !!user);
  const qc = useQueryClient();
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const out = useMutation({
    mutationFn: (familyId: string) => platform.appSignOut(user!.role, user!.id, familyId),
    onSuccess: () => qc.invalidateQueries({ queryKey: key('app-usage', 'user') }),
  });
  const d = q.data;
  const day = (ymd: string | null) => (ymd ? dayTitle(ymd, today) : 'Never');
  return (
    <Dialog
      open={!!user}
      onClose={onClose}
      title={d?.name ?? 'Person'}
      size="xl"
      testID="app-usage-user"
    >
      {q.isLoading ? (
        <Muted className="py-4">Loading…</Muted>
      ) : q.isError || !d ? (
        <Muted className="py-4">Couldn't load this person. Close and try again.</Muted>
      ) : (
        <View className="gap-4">
          <Muted>{`${d.role}${d.school ? ` at ${d.school}` : ''}`}</Muted>
          <View className="gap-2">
            {[
              ['Last on the app', day(d.lastAppDay)],
              ['Last on the website', day(d.lastWebDay)],
              ['Active days, last 4 weeks', String(d.activeDays)],
              ['Active time today', d.activeToday ? duration(d.activeToday) : 'Not recorded yet'],
              [
                'Active time, last 7 days',
                d.activeWeek ? duration(d.activeWeek) : 'Not recorded yet',
              ],
              ...d.phones.map((p, i) => [
                d.phones.length > 1 ? `Phone ${i + 1}` : 'Phone',
                `${[p.phone, p.os].filter(Boolean).join(' · ') || 'Not known'}, ${lastUsed(p.lastSeenAt, today)}`,
              ]),
            ].map(([l, v]) => (
              <View key={l} className="flex-row justify-between gap-3">
                <Text className="text-[14px] text-slate-500">{l}</Text>
                <Text className="shrink text-right text-[14px]">{v}</Text>
              </View>
            ))}
          </View>
          <SessionList sessions={d.sessions} onSignOut={(id) => out.mutate(id)} />
        </View>
      )}
    </Dialog>
  );
}

function WebUsers({
  s,
  wide,
  onUser,
}: {
  s: AppUsageSummary;
  wide: boolean;
  onUser: (u: UserRef) => void;
}) {
  const { total, list } = s.webUsers;
  return (
    <Card wide={wide} className="gap-1" testID="app-usage-web-users">
      <View className="pb-1.5">
        <CardHead title="Website users" sub="Last 7 days" />
      </View>
      {list.length === 0 ? (
        <Muted className="py-2">No one has used the website yet.</Muted>
      ) : (
        list.map((u) => (
          <Pressable
            key={`${u.userRole}:${u.userId}`}
            accessibilityRole="button"
            onPress={() => onUser({ role: u.userRole, id: u.userId })}
            className="flex-row items-center justify-between gap-2 py-2"
          >
            <Text className="shrink text-[15px]" numberOfLines={1}>
              {u.name}
              <Text className="text-slate-500">{` · ${u.role}${u.school ? ` at ${u.school}` : ''}`}</Text>
            </Text>
            <Text className="text-[13px] text-slate-500">
              {`${dayTitle(u.lastDay, s.today)} · ${u.days === 1 ? '1 day' : `${u.days} days`}`}
            </Text>
          </Pressable>
        ))
      )}
      {total > list.length ? (
        <Muted className="pt-1">{`and ${total - list.length} more`}</Muted>
      ) : null}
    </Card>
  );
}

function BySchool({ s, wide }: { s: AppUsageSummary; wide: boolean }) {
  return (
    <Card wide={wide} className="gap-1" testID="app-usage-schools">
      <View className="pb-1.5">
        <CardHead title="By school" sub="People who used it this week" />
      </View>
      {s.schools.map((x) => (
        <View key={x.id} className="gap-1.5 py-2.5">
          <View className="flex-row items-baseline justify-between gap-2">
            <Text className="min-w-0 flex-1 text-[14px] leading-5">{x.name}</Text>
            <Text tabular className="shrink-0 text-[14px] text-slate-500">
              {x.peopleThisWeek ? (
                <>
                  <Text weight="semibold" className="text-[14px]">
                    {x.people
                      ? `${Math.round((x.peopleThisWeek / x.people) * 100)}%`
                      : x.peopleThisWeek}
                  </Text>
                  {x.people ? ` ${x.peopleThisWeek} of ${x.people.toLocaleString()}` : ''}
                </>
              ) : (
                'No one yet'
              )}
            </Text>
          </View>
          <Track share={x.people ? x.peopleThisWeek / x.people : x.peopleThisWeek ? 1 : 0} />
        </View>
      ))}
    </Card>
  );
}

/** Retention: who came back this week, and who has gone quiet. */
function Retention({
  s,
  wide,
  onUser,
}: {
  s: AppUsageSummary;
  wide: boolean;
  onUser: (u: UserRef) => void;
}) {
  const r = s.retention;
  const back = r.lastWeek ? Math.round((r.returning / r.lastWeek) * 100) : null;
  return (
    <Card wide={wide} className="gap-3" testID="app-usage-retention">
      <CardHead title="Coming back" sub="Last 7 days" />
      <Text className="text-[15px] leading-[22px]">
        <Text weight="bold">{r.thisWeek}</Text>
        {` people this week, `}
        <Text weight="bold">{r.lastWeek}</Text>
        {` the week before. `}
        {back === null ? null : (
          <>
            <Text weight="bold">{back}%</Text>
            {` of last week's people came back.`}
          </>
        )}
      </Text>
      <View className="gap-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
        <Text weight="semibold" className="text-[14px]">
          {`Gone quiet · ${r.quiet.total}`}
        </Text>
        {r.quiet.list.length === 0 ? (
          <Muted>No one used it in the last 4 weeks and then stopped.</Muted>
        ) : (
          <View className="flex-row flex-wrap gap-2">
            {r.quiet.list.map((u) => (
              <Pressable
                key={`${u.userRole}:${u.userId}`}
                accessibilityRole="button"
                onPress={() => onUser({ role: u.userRole, id: u.userId })}
                className="flex-row items-center gap-2 rounded-full border border-slate-200 py-1 pl-1 pr-3 dark:border-slate-700"
              >
                <Avatar name={u.name} tone="red" size={26} />
                <Text className="text-[13px]" numberOfLines={1}>
                  {u.name}
                </Text>
                <Text className="text-[11px] text-slate-500">{`last ${shortDate(u.lastDay)}`}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {r.quiet.total > r.quiet.list.length ? (
          <Muted>{`and ${r.quiet.total - r.quiet.list.length} more`}</Muted>
        ) : null}
      </View>
    </Card>
  );
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hour12 = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;

/** Peak hours: sign-in activity by weekday and hour, darker = busier. */
function Hours({ s, wide }: { s: AppUsageSummary; wide: boolean }) {
  const max = Math.max(1, ...s.hours.flat());
  const [hov, setHov] = useState<{ d: number; h: number } | null>(null);
  const line = hov
    ? `${WEEKDAYS[hov.d]} ${hour12(hov.h)}: ${active(s.hours[hov.d]![hov.h]!)}`
    : 'Choose a square for its number';
  return (
    <Card wide={wide} className="gap-3" testID="app-usage-hours">
      <CardHead title="Busy hours" sub="Last 30 days. Darker means more people." />
      <Text className="text-[14px] text-slate-700 dark:text-slate-300">{line}</Text>
      <View className="gap-[3px]">
        {s.hours.map((row, d) => (
          <View key={d} className="flex-row items-center gap-[3px]">
            <Text className="w-8 text-[11px] text-slate-500">{WEEKDAYS[d]}</Text>
            {row.map((n, h) => (
              <Pressable
                key={h}
                accessibilityLabel={`${WEEKDAYS[d]} ${hour12(h)}: ${active(n)}`}
                onPress={() => setHov({ d, h })}
                onHoverIn={() => setHov({ d, h })}
                onHoverOut={() => setHov(null)}
                className="h-4 min-w-0 flex-1 rounded-[3px] bg-blue-600"
                style={{ opacity: n ? 0.15 + 0.85 * (n / max) : 0.06 }}
              />
            ))}
          </View>
        ))}
        <View className="flex-row gap-[3px]">
          <View className="w-8" />
          {Array.from({ length: 24 }, (_, h) => (
            <View key={h} className="min-w-0 flex-1 items-center">
              {h % 6 === 0 ? (
                <Text
                  className="text-center text-[11px] text-slate-500"
                  // Wider than its square; the squares beside it have no label.
                  style={{ width: 36, marginHorizontal: -18 }}
                >
                  {hour12(h)}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      </View>
      <Muted>
        People active in that hour, added up over the last 30 days. Fills in from the day this was
        turned on.
      </Muted>
    </Card>
  );
}

const active = (n: number) => `${n} ${n === 1 ? 'person' : 'people'} active`;

// ---------------------------------------------------------------- section 2

/** Phones installed but not used for 4 weeks. */
function IdlePhones({
  s,
  wide,
  today,
  onOpen,
}: {
  s: AppUsageSummary;
  wide: boolean;
  today: string;
  onOpen: (p: AppUsagePerson) => void;
}) {
  const { total, list } = s.idlePhones;
  return (
    <Card wide={wide} className="gap-1" testID="app-usage-idle">
      <CardHead title="Not used lately" sub="Phones not used for 4 weeks or more" />
      {list.length === 0 ? (
        <Muted className="py-2">Every phone was used in the last 4 weeks.</Muted>
      ) : (
        list.map((p, i) => (
          <PersonRow
            key={p.id}
            p={p}
            right={lastUsed(p.lastSeenAt, today)}
            tone="blue"
            first={i === 0}
            wide={wide}
            onPress={() => onOpen(p)}
          />
        ))
      )}
      {total > list.length ? (
        <Muted className="pt-1">{`and ${total - list.length} more`}</Muted>
      ) : null}
    </Card>
  );
}

function Roles({ s, wide }: { s: AppUsageSummary; wide: boolean }) {
  const rows = [
    { l: 'Students', v: s.roles.student, c: 'bg-blue-600' },
    { l: 'Teachers', v: s.roles.teacher, c: 'bg-blue-900' },
    { l: 'Admins', v: s.roles.admin, c: 'bg-slate-400' },
  ];
  const all = rows.reduce((a, r) => a + r.v, 0) || 1;
  return (
    <Card wide={wide} className="gap-3" testID="app-usage-roles">
      <CardHead title="Phones by role" sub={installAnswer(s)} />
      <SplitBar parts={rows.map((r) => ({ share: r.v / all, className: r.c }))} />
      {rows.map((r) => (
        <View key={r.l} className="flex-row items-center gap-3 py-1">
          <View className={cn('h-3 w-3 rounded-[4px]', r.c)} />
          <Text className="flex-1 text-[14px]">{r.l}</Text>
          <Text weight="semibold" tabular className="text-[14px]">
            {r.v.toLocaleString()}
          </Text>
        </View>
      ))}
      <Muted className="border-t border-slate-100 pt-3 leading-5 dark:border-slate-800">
        A person with two phones counts twice.
      </Muted>
    </Card>
  );
}

function Newest({
  s,
  wide,
  onOpen,
  onAll,
}: {
  s: AppUsageSummary;
  wide: boolean;
  onOpen: (p: AppUsagePerson) => void;
  onAll: () => void;
}) {
  const all = `See all ${s.totals.phones} phone${s.totals.phones === 1 ? '' : 's'}`;
  return (
    <Card wide={wide} className={wide ? 'px-5 py-3' : 'px-4 py-2'} testID="app-usage-newest">
      <View
        className={cn('flex-row items-center justify-between', wide ? 'pb-1 pt-2' : 'pb-1 pt-2')}
      >
        <Text weight="semibold" accessibilityRole="header" className="text-[16px] leading-6">
          Newest installs
        </Text>
        {wide ? <LinkButton label={all} onPress={onAll} className="min-h-10 px-1" /> : null}
      </View>
      {s.newest.length === 0 ? (
        <Muted className="py-3">No phones yet.</Muted>
      ) : (
        s.newest.map((p, i) => (
          <PersonRow
            key={p.id}
            p={p}
            right={installedWhen(p.firstSeenAt, s.today)}
            tone="blue"
            first={i === 0}
            wide={wide}
            onPress={() => onOpen(p)}
            testID={`app-usage-new-${p.id}`}
          />
        ))
      )}
      {!wide ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAll}
          testID="app-usage-all"
          className="border-border active:bg-accent bg-card mb-2 mt-1 min-h-12 items-center justify-center rounded-[12px] border"
        >
          <Text weight="semibold" className="text-[15px]">
            {all}
          </Text>
        </Pressable>
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------- section 3

const STATUS_LOOK: Record<
  StatusRow['key'],
  { icon: LucideIcon; bg: string; fg: string; bar: string }
> = {
  upToDate: {
    icon: Check,
    bg: 'bg-green-100 dark:bg-green-950',
    fg: '#15803d',
    bar: 'bg-green-600',
  },
  updateWaiting: {
    icon: ArrowUp,
    bg: 'bg-amber-100 dark:bg-amber-950',
    fg: '#b45309',
    bar: 'bg-amber-500',
  },
  cantOpen: { icon: Ban, bg: 'bg-red-100 dark:bg-red-950', fg: '#b91c1c', bar: 'bg-red-600' },
};

function Versions({ s, wide }: { s: AppUsageSummary; wide: boolean }) {
  const rows = statusRows(s);
  const note = unknownNote(s);
  return (
    <Card wide={wide} className="gap-1.5" testID="app-usage-versions">
      <CardHead title="App version" sub={versionAnswer(s)} />
      <View className="my-1.5">
        <SplitBar
          parts={rows.map((r) => ({ share: r.share, className: STATUS_LOOK[r.key].bar }))}
        />
      </View>
      {rows.map((r, i) => {
        const look = STATUS_LOOK[r.key];
        return (
          <View
            key={r.key}
            className={cn(
              'flex-row items-center',
              wide ? 'gap-3.5 py-3' : 'gap-3 py-2.5',
              i > 0 && 'border-t border-slate-100 dark:border-slate-800',
            )}
            testID={`app-usage-status-${r.key}`}
          >
            <View
              className={cn('shrink-0 items-center justify-center rounded-full', look.bg)}
              style={{ width: 32, height: 32 }}
            >
              <Icon icon={look.icon} size={16} rawColor={look.fg} />
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
              <Text weight="medium" className="text-[14px] leading-5">
                {r.label}
              </Text>
              <Text className="text-[13px] leading-[18px] text-slate-500">{r.note}</Text>
            </View>
            <Text
              weight="semibold"
              tabular
              className={cn(
                'text-[16px]',
                r.n === 0
                  ? 'text-slate-400'
                  : r.key === 'cantOpen'
                    ? 'text-red-700 dark:text-red-400'
                    : undefined,
              )}
            >
              {r.n}
            </Text>
          </View>
        );
      })}
      {note ? (
        <Muted
          className={cn(
            'border-t border-slate-100 leading-5 dark:border-slate-800',
            wide ? 'pt-2.5' : 'pt-2',
          )}
        >
          {note}
        </Muted>
      ) : null}
    </Card>
  );
}

function useSendLink(url: string | null) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const send = async () => {
    if (!url) {
      toast.error("There's no download link yet.");
      return;
    }
    if (CAN_COPY) {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        toast.success('Download link copied.');
      } catch {
        toast.error("Couldn't copy the link.");
      }
      return;
    }
    await Share.share({ message: url }).catch(() => undefined);
  };
  const label = CAN_COPY
    ? copied
      ? 'Link copied'
      : 'Copy the download link'
    : 'Send the download link';
  return { send, label, icon: CAN_COPY ? Copy : Share2 };
}

function Blocked({
  s,
  wide,
  onOpen,
  onAll,
  link,
}: {
  s: AppUsageSummary;
  wide: boolean;
  onOpen: (p: AppUsagePerson) => void;
  onAll: () => void;
  link: ReturnType<typeof useSendLink>;
}) {
  const n = s.totals.cantOpen;
  const waiting = s.versions.updateWaiting;
  const helper = CAN_COPY
    ? 'Paste it in WhatsApp or a text to them.'
    : 'Send it by WhatsApp or a text.';
  const allLabel = wide
    ? `See all ${n}`
    : waiting
      ? `See all ${n}, and the ${waiting} waiting to update`
      : `See all ${n}`;
  return (
    <Card wide={wide} tone="red" className="gap-1" testID="app-usage-blocked">
      <Text weight="semibold" className={wide ? 'text-[18px]' : 'text-[17px]'}>
        {n === 1 ? "This person can't open the app" : `These ${n} can't open the app`}
      </Text>
      <Text
        className={cn(
          'pb-1.5 text-slate-600 dark:text-slate-300',
          wide ? 'text-[15px] leading-[21px]' : 'text-[14px] leading-5',
        )}
      >
        Their version is too old. Send them the download link so they can reinstall.
      </Text>
      {s.cantOpen.map((p) => (
        <PersonRow
          key={p.id}
          p={p}
          right={lastUsed(p.lastSeenAt, s.today)}
          tone="red"
          wide={wide}
          tall={!wide}
          onPress={() => onOpen(p)}
          testID={`app-usage-blocked-${p.id}`}
        />
      ))}
      {wide ? (
        <>
          <View className="flex-row flex-wrap items-center gap-3 pt-3">
            <DarkButton
              label={link.label}
              icon={link.icon}
              onPress={() => void link.send()}
              className="min-h-12 px-5"
              testID="app-usage-copy"
            />
            <LinkButton
              label={allLabel}
              onPress={onAll}
              className="min-h-12 px-3"
              testID="app-usage-blocked-all"
            />
          </View>
          <Text className="pt-1 text-[13px] text-slate-500">{helper}</Text>
        </>
      ) : (
        <>
          <DarkButton
            label={link.label}
            icon={link.icon}
            onPress={() => void link.send()}
            className="mt-2 min-h-[52px]"
            testID="app-usage-copy"
          />
          <Text className="pt-1 text-center text-[13px] text-slate-500">{helper}</Text>
          <LinkButton
            label={allLabel}
            onPress={onAll}
            className="min-h-11"
            testID="app-usage-blocked-all"
          />
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- person view

function PersonView({
  p,
  today,
  phone,
  onClose,
  link,
}: {
  p: AppUsagePerson | null;
  today: string;
  phone: boolean;
  onClose: () => void;
  link: ReturnType<typeof useSendLink>;
}) {
  const insets = useSafeAreaInsets();
  const { shadows } = useTheme();
  const last = useRef(p);
  if (p) last.current = p;
  const shown = p ?? last.current;
  const detail = useUserDetail(shown?.userRole, shown?.userId, !!p);
  if (!shown) return null;
  const box = statusBox(shown.status);
  const red = shown.status === 'cantOpen';
  const boxTone =
    shown.status === 'cantOpen'
      ? [
          'bg-red-50 dark:bg-red-950/50',
          'text-red-800 dark:text-red-300',
          'text-red-900 dark:text-red-200',
        ]
      : shown.status === 'updateWaiting'
        ? [
            'bg-amber-50 dark:bg-amber-950/50',
            'text-amber-800 dark:text-amber-300',
            'text-amber-900 dark:text-amber-200',
          ]
        : shown.status === 'upToDate'
          ? [
              'bg-green-50 dark:bg-green-950/50',
              'text-green-800 dark:text-green-300',
              'text-green-900 dark:text-green-200',
            ]
          : ['bg-muted', 'text-foreground', 'text-slate-600 dark:text-slate-300'];
  const canSend = shown.status === 'cantOpen' || shown.status === 'updateWaiting';
  const facts = personFacts(shown, today);
  const body = (
    <>
      <View className={cn('flex-row items-center', phone ? 'gap-3' : 'gap-3.5')}>
        <Avatar name={shown.name} tone={red ? 'red' : 'blue'} size={phone ? 48 : 52} />
        <View className="min-w-0 flex-1">
          <Text
            weight="semibold"
            numberOfLines={1}
            className={phone ? 'text-[19px]' : 'text-[20px]'}
          >
            {shown.name}
          </Text>
          <Text className="text-[15px] text-slate-500 dark:text-slate-400">{personSub(shown)}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          className="hover:bg-accent active:bg-accent h-11 w-11 items-center justify-center rounded-[10px]"
        >
          <Icon icon={XIcon} size={20} color="mutedForeground" />
        </Pressable>
      </View>
      <View className={cn('gap-1 rounded-[14px] px-4 py-3.5', boxTone[0])}>
        <Text weight="semibold" className={cn('text-[16px]', boxTone[1])}>
          {box.title}
        </Text>
        <Text
          className={cn(phone ? 'text-[14px] leading-5' : 'text-[15px] leading-[21px]', boxTone[2])}
        >
          {box.body}
        </Text>
      </View>
      <View>
        {facts.map((f, i) => (
          <View
            key={f.l}
            className={cn(
              'flex-row justify-between gap-3 py-3',
              i > 0 && 'border-t border-slate-100 dark:border-slate-800',
            )}
          >
            <Text className="text-[15px] text-slate-500 dark:text-slate-400">{f.l}</Text>
            <Text weight="medium" className="shrink text-right text-[15px]">
              {f.v}
            </Text>
          </View>
        ))}
      </View>
      {detail.data ? <SessionList sessions={detail.data.sessions} limit={5} /> : null}
    </>
  );
  return (
    <AnimatedModal visible={!!p} onRequestClose={onClose} variant={phone ? 'sheet' : 'center'}>
      <View className={cn('flex-1', phone ? 'justify-end' : 'items-center justify-center p-6')}>
        <Pressable accessibilityLabel="Close" className="absolute inset-0" onPress={onClose} />
        <View
          accessibilityViewIsModal
          aria-label={shown.name}
          testID="app-usage-person"
          className={cn(
            'bg-card w-full',
            phone
              ? 'gap-4 rounded-t-[22px] px-5 pt-2'
              : 'max-w-[460px] gap-[18px] rounded-[20px] p-6',
          )}
          style={{ boxShadow: shadows.popover, paddingBottom: phone ? 28 + insets.bottom : 24 }}
        >
          {phone ? (
            <View className="items-center">
              <View className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
            </View>
          ) : null}
          {body}
          {phone ? (
            canSend ? (
              <DarkButton
                label={link.label}
                onPress={() => void link.send()}
                className="min-h-[52px]"
              />
            ) : null
          ) : (
            <View className="flex-row justify-end gap-2.5">
              <Pressable
                accessibilityRole="button"
                onPress={onClose}
                className="border-border bg-card hover:bg-accent min-h-12 items-center justify-center rounded-[12px] border px-[18px]"
              >
                <Text weight="semibold" className="text-[16px]">
                  Close
                </Text>
              </Pressable>
              {canSend ? (
                <DarkButton
                  label={link.label}
                  onPress={() => void link.send()}
                  className="min-h-12 px-5"
                />
              ) : null}
            </View>
          )}
        </View>
      </View>
    </AnimatedModal>
  );
}

// ---------------------------------------------------------------- phone list ("See all")

const FILTERS: { value: AppPhoneFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'cantOpen', label: "Can't open" },
  { value: 'updateWaiting', label: 'Waiting' },
  { value: 'upToDate', label: 'Up to date' },
  { value: 'unknown', label: 'Not known' },
];

function PhoneList({
  open,
  initial,
  today,
  wide,
  onClose,
  onOpen,
}: {
  open: boolean;
  initial: AppPhoneFilter;
  today: string;
  wide: boolean;
  onClose: () => void;
  onOpen: (p: AppUsagePerson) => void;
}) {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const [filter, setFilter] = useState<AppPhoneFilter>(initial);
  useEffect(() => {
    if (open) setFilter(initial);
  }, [open, initial]);
  const q = useQuery({
    queryKey: key('app-usage', 'phones', filter),
    queryFn: ({ signal }) => platform.appPhones(filter, signal),
    enabled: open,
    staleTime: 60_000,
  });
  const rows = q.data ?? [];
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Phones with the app"
      size="xl"
      testID="app-usage-phones"
    >
      <View style={{ marginHorizontal: -2 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <SegPick
            options={FILTERS}
            value={filter}
            onChange={setFilter}
            label="Show"
            testID="app-usage-filter"
          />
        </ScrollView>
      </View>
      {q.isLoading ? (
        <Muted className="py-4">Loading…</Muted>
      ) : q.isError ? (
        <Muted className="py-4">Couldn't load the phones. Close and try again.</Muted>
      ) : rows.length === 0 ? (
        <Muted className="py-4">No phones here.</Muted>
      ) : (
        <View>
          {rows.map((p, i) => (
            <PersonRow
              key={p.id}
              p={p}
              right={lastUsed(p.lastSeenAt, today)}
              tone={p.status === 'cantOpen' ? 'red' : 'blue'}
              first={i === 0}
              wide={wide}
              onPress={() => onOpen(p)}
            />
          ))}
        </View>
      )}
    </Dialog>
  );
}

const RANGE_OPTIONS = [
  { value: 7, label: 'Last 7 days' },
  { value: 28, label: 'Last 4 weeks' },
  { value: 90, label: 'Last 3 months' },
] as const;
const ROLE_OPTIONS = [
  { value: 'all', label: 'Everyone' },
  { value: 'student', label: 'Students' },
  { value: 'teacher', label: 'Teachers' },
  { value: 'admin', label: 'Admins' },
] as const;
const CLIENT_OPTIONS = [
  { value: 'all', label: 'App and website' },
  { value: 'native', label: 'App' },
  { value: 'web', label: 'Website' },
] as const;

function csvOf(
  rows: { day: string; name: string; role: string; school: string; client: string }[],
) {
  const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return [
    'Day,Name,Role,School,Client',
    ...rows.map((r) => [r.day, r.name, r.role, r.school, r.client].map(cell).join(',')),
  ].join('\n');
}

function FilterBar({
  filters,
  schools,
  onChange,
}: {
  filters: AppUsageFilters;
  schools: { id: number; name: string }[];
  onChange: (f: AppUsageFilters) => void;
}) {
  const phone = useBreakpoint() === 'mobile';
  const platform = usePlatformApi();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const csv = csvOf(await platform.appExport(filters));
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        a.download = `app-usage-${filters.range}d.csv`;
        a.click();
        URL.revokeObjectURL(a.href);
      } else {
        await Share.share({ message: csv });
      }
    } catch {
      toast.error("Couldn't export. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const csv = (
    <Button
      variant="outline"
      icon={Download}
      label={busy ? 'Preparing…' : 'Download CSV'}
      disabled={busy}
      onPress={() => void download()}
    />
  );
  return (
    <View
      testID="app-usage-filters"
      className={phone ? undefined : 'flex-row flex-wrap items-center gap-2'}
    >
      <FilterRow>
        <FilterSelect
          label="Dates"
          value={filters.range}
          options={RANGE_OPTIONS}
          onChange={(range) => onChange({ ...filters, range })}
          className="w-[180px]"
          testID="app-usage-range"
        />
        <FilterSelect
          label="School"
          value={filters.school ?? 0}
          options={[
            { value: 0, label: 'All' },
            ...schools.map((x) => ({ value: x.id, label: x.name })),
          ]}
          onChange={(v) => onChange({ ...filters, school: v || undefined })}
          className="w-[210px]"
          testID="app-usage-school"
        />
        <FilterSelect
          label="People"
          value={filters.role ?? 'all'}
          options={ROLE_OPTIONS}
          onChange={(v) => onChange({ ...filters, role: v === 'all' ? undefined : v })}
          className="w-[170px]"
          testID="app-usage-role"
        />
        <FilterSelect
          label="Used on"
          value={filters.client ?? 'all'}
          options={CLIENT_OPTIONS}
          onChange={(v) => onChange({ ...filters, client: v === 'all' ? undefined : v })}
          className="w-[220px]"
          testID="app-usage-client"
        />
        {phone ? csv : null}
      </FilterRow>
      {phone ? null : <View className="flex-1 items-end">{csv}</View>}
    </View>
  );
}

function SearchBox({
  filters,
  onUser,
}: {
  filters: AppUsageFilters;
  onUser: (u: UserRef) => void;
}) {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const q = useQuery({
    queryKey: key('app-usage', 'search', term, filters),
    queryFn: ({ signal }) => platform.appSearch(term, filters, signal),
    enabled: term.length >= 2,
    staleTime: 60_000,
  });
  const hits: AppSearchHit[] = term.length >= 2 ? (q.data ?? []) : [];
  return (
    <View className="gap-1.5">
      <Input
        value={text}
        onChangeText={setText}
        placeholder="Find a person by name"
        accessibilityLabel="Find a person"
        maxLength={60}
      />
      {term.length >= 2 ? (
        <View
          className="absolute left-0 right-0 top-12 rounded-[10px] border border-slate-200 bg-white px-3.5 py-1"
          style={{ boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)' }}
        >
          {q.isLoading ? (
            <Muted className="py-2">Searching…</Muted>
          ) : hits.length === 0 ? (
            <Muted className="py-2">No one found.</Muted>
          ) : (
            hits.map((h) => (
              <Pressable
                key={`${h.userRole}:${h.userId}`}
                accessibilityRole="button"
                onPress={() => {
                  onUser({ role: h.userRole, id: h.userId });
                  setText('');
                }}
                className="flex-row items-center justify-between gap-2 py-2"
              >
                <Text className="shrink text-[15px]" numberOfLines={1}>
                  {h.name}
                </Text>
                <Text className="text-[13px] text-slate-500">{`${h.role}${h.school ? ` · ${h.school}` : ''}`}</Text>
              </Pressable>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- screen

export function AppUsageScreen() {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const phone = useBreakpoint() === 'mobile';
  const two = useMinWidth('lg');
  const three = useMinWidth('xl');
  const [filters, setFilters] = usePageState<AppUsageFilters>('filters', DEFAULT_FILTERS);
  const q = useQuery({
    queryKey: key('app-usage', filters),
    queryFn: ({ signal }) => platform.appUsage(filters, signal),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
  const s = q.data;
  /** The bar that was pressed; today until then. */
  const [picked, setPicked] = useState<string | null>(null);
  const day = s?.days.some((d) => d.day === picked) ? picked! : (s?.today ?? '');

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), STAMP_TICK_MS);
    return () => clearInterval(t);
  }, []);

  const [person, setPerson] = useState<AppUsagePerson | null>(null);
  const [userRef, setUserRef] = useState<UserRef | null>(null);
  const [list, setList] = useState<{ open: boolean; filter: AppPhoneFilter }>({
    open: false,
    filter: 'all',
  });
  const link = useSendLink(s?.downloadUrl ?? null);
  const openFromList = (p: AppUsagePerson) => {
    setList((l) => ({ ...l, open: false }));
    setPerson(p);
  };
  const wide = !phone;
  const first = s ? isFirstDay(s) : false;

  return (
    <>
      <PlatformPage
        title="App usage"
        sub={s ? updatedAgo(s.updatedAt, now).replace('u', 'U') : undefined}
        onRefresh={() => void q.refetch()}
        refreshing={q.isRefetching}
      >
        {!s ? (
          q.isError ? (
            <PlainCard testID="app-usage-error">
              <StateMessage
                icon={AlertCircle}
                tone="red"
                title="Couldn't load app usage"
                text="Check your connection, then try again."
                action={<Button label="Try again" onPress={() => void q.refetch()} />}
              />
            </PlainCard>
          ) : (
            <LoadingState label="Loading app usage…" />
          )
        ) : (
          <>
            <FilterBar
              filters={filters}
              schools={s.schools.map((x) => ({ id: x.id, name: x.name }))}
              onChange={setFilters}
            />
            {first ? (
              <Note
                tone="blue"
                icon={AlertCircle}
                title="Counting started today"
                text="Daily numbers and versions fill in as people open the new app."
              />
            ) : null}
            <UsageTiles s={s} />
            <Row on={two}>
              <Col2 on={two} flex={2}>
                <UseChart s={s} wide={wide} day={day} onDay={setPicked} />
              </Col2>
              <Col2 on={two}>
                <BySchool s={s} wide={wide} />
              </Col2>
            </Row>
            {!first && s.totals.cantOpen > 0 ? (
              <Blocked
                s={s}
                wide={wide}
                onOpen={setPerson}
                onAll={() => setList({ open: true, filter: 'cantOpen' })}
                link={link}
              />
            ) : null}
            <Row on={three}>
              <Col2 on={three}>
                <Roles s={s} wide={wide} />
              </Col2>
              <Col2 on={three}>
                <Versions s={s} wide={wide} />
              </Col2>
              <Col2 on={three} flex={1.2}>
                <Hours s={s} wide={wide} />
              </Col2>
            </Row>
            <WhoUsed s={s} day={day} filters={filters} table={two} onUser={setUserRef} />
            <Row on={two}>
              <Col2 on={two}>
                <Retention s={s} wide={wide} onUser={setUserRef} />
                <Newest
                  s={s}
                  wide={wide}
                  onOpen={setPerson}
                  onAll={() => setList({ open: true, filter: 'all' })}
                />
              </Col2>
              <Col2 on={two}>
                <WebUsers s={s} wide={wide} onUser={setUserRef} />
                <IdlePhones s={s} wide={wide} today={s.today} onOpen={setPerson} />
              </Col2>
            </Row>
            <Text className="text-[14px] leading-5 text-slate-500">
              {`Counts phones and tablets that signed in to the app, ${updatedAgo(s.updatedAt, now)}. Names show only to super admins.`}
            </Text>
          </>
        )}
      </PlatformPage>
      <PersonView
        p={person}
        today={s?.today ?? ''}
        phone={phone}
        onClose={() => setPerson(null)}
        link={link}
      />
      <UserDialog user={userRef} today={s?.today ?? ''} onClose={() => setUserRef(null)} />
      <PhoneList
        open={list.open}
        initial={list.filter}
        today={s?.today ?? ''}
        wide={wide}
        onClose={() => setList((l) => ({ ...l, open: false }))}
        onOpen={openFromList}
      />
    </>
  );
}

/** Cards side by side when `on`, stacked otherwise. */
const Row = ({ on, children }: { on: boolean; children: ReactNode }) => (
  <View className={cn('gap-5', on && 'flex-row items-stretch')}>{children}</View>
);
const Col2 = ({ on, flex = 1, children }: { on: boolean; flex?: number; children: ReactNode }) => (
  <View className="min-w-0 gap-5" style={on ? { flex } : undefined}>
    {children}
  </View>
);
