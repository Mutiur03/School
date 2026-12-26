/**
 * Overview (mockup "Super admin panel redesign 2"). Four counts, the "Needs you" list (SMS that
 * stopped working, late payments, requests for texts, trials ending within 14 days) with the
 * action on each row, the latest activity, the shared SMS account and the app sign-in code.
 * Starting a paid year or extending a trial opens the school's billing with the dates filled in;
 * nothing changes until Save there.
 */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Plus, RefreshCw, TriangleAlert } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { EntryTile, schoolName } from '@/features/activity/ActivityParts';
import {
  dayHeading,
  detailOf,
  timeOf,
  today as dhakaToday,
  whoOf,
} from '@/features/activity/model';
import { useActivityKey } from '@/features/activity/queries';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { Card, DOT, Dot, Logo, Pill, StateMessage } from '@/features/platform/kit';
import { LinkText, PlatformPage, Tiles } from '@/features/platform/look';
import {
  fleetStats,
  isLowBalance,
  paidEndingSoon,
  smsSummary,
  type NeedItem,
} from '@/features/platform/model';
import { CodeCard } from '@/features/platform/PlatformCodeDialog';
import { useTopupDecision } from '@/features/platform/SmsTopupRequests';
import { usePlatformNeeds } from '@/features/platform/ui';
import type { PlatformSchool } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi, useSession } from '@/session/ApiProvider';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const today = () => {
  const d = new Date();
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function PlatformOverviewScreen() {
  const router = useRouter();
  const phone = useBreakpoint() === 'mobile';
  const laptop = useMinWidth('lg');
  const { schoolsQ: q, smsQ, needs, needIds, waiting, refetch } = usePlatformNeeds();
  const topup = useTopupDecision();
  const schools = useMemo(() => q.data ?? [], [q.data]);
  const smsRows = smsQ.data?.schools ?? [];
  const stats = fleetStats(schools);
  const byId = useMemo(() => new Map(schools.map((s) => [s.id, s])), [schools]);
  const paid = schools.filter((s) => s.subscription?.status === 'active').length;
  const paidSoon = paidEndingSoon(schools);
  const students = schools.reduce((n, s) => n + (s.students ?? 0), 0);
  const loading = q.isPending;
  const low = smsRows.filter(
    (r) => r.configured && !r.self_hosted && isLowBalance(r.estimated_sms),
  ).length;

  const open = (school: number | 'new', tab?: string, fill?: string) =>
    router.push({
      pathname: '/platform/schools',
      params: { school: String(school), ...(tab ? { tab } : {}), ...(fill ? { fill } : {}) },
    });

  const tiles = [
    {
      label: 'Schools',
      value: stats.total,
      sub: students ? plural(students, 'student').replace(/^\d+/, students.toLocaleString()) : '',
    },
    {
      label: 'On free trial',
      value: stats.trialing,
      dot: DOT.blue,
      sub: stats.trialsEndingSoon
        ? `${stats.trialsEndingSoon} ending within 14 days`
        : 'None ending soon',
    },
    {
      label: 'Paid',
      value: paid,
      dot: DOT.green,
      sub: paidSoon ? `${paidSoon} ending within a month` : 'None ending within a month',
    },
    {
      label: 'Needs you',
      value: needIds.size,
      dot: needIds.size ? DOT.amber : undefined,
      sub: needIds.size ? 'Billing and SMS' : 'All clear',
    },
  ];

  const actionsOf = (n: NeedItem) => {
    const btn = (label: string, onPress: () => void, main = false) => (
      <Button
        key={label}
        variant={main ? 'default' : 'outline'}
        className={phone ? 'flex-1' : undefined}
        label={label}
        disabled={n.kind === 'sms-request' && topup.busy}
        onPress={onPress}
      />
    );
    const year = btn('Start paid year', () => open(n.schoolId, 'billing', 'paid-year'));
    const request = waiting.find((r) => r.id === n.requestId);
    switch (n.kind) {
      case 'sms-request':
        return request
          ? [
              btn('Decline', () => topup.decline(request)),
              request.school.self_hosted
                ? btn('Open SMS', () => open(n.schoolId, 'sms'))
                : btn(`Add ${request.amount.toLocaleString()}`, () => topup.approve(request), true),
            ]
          : null;
      case 'trial-ending':
        return [btn('Extend trial', () => open(n.schoolId, 'billing', 'trial')), year];
      case 'payment-due':
        return year;
      case 'locked':
        return btn('Open billing', () => open(n.schoolId, 'billing'));
      case 'sms-broken':
        return btn('Fix SMS', () => open(n.schoolId, 'sms'));
      case 'sms-low':
        return btn('Add texts', () => open(n.schoolId, 'sms'));
      default:
        return btn('Set up SMS', () => open(n.schoolId, 'sms'));
    }
  };

  const needsCard = (
    <Card
      testID="platform-needs"
      title="Needs you"
      sub={
        loading ? undefined : needs.length ? plural(needIds.size, 'school') : 'Nothing right now'
      }
      flush
    >
      {loading ? (
        [0, 1, 2].map((i) => <RowSkeleton key={i} first={i === 0} />)
      ) : needs.length ? (
        needs.map((n, i) => {
          const s = byId.get(n.schoolId);
          return s ? (
            <NeedRow
              key={`${n.schoolId}-${n.kind}-${n.requestId ?? ''}`}
              n={n}
              s={s}
              first={i === 0}
              phone={phone}
              onOpen={() => open(n.schoolId, n.tab)}
              actions={actionsOf(n)}
            />
          ) : null;
        })
      ) : (
        <Text className="px-5 py-6 text-[14px] leading-5 text-slate-500">
          No trials ending soon, no payments due and every school can send texts.
        </Text>
      )}
    </Card>
  );

  const smsCard = (
    <Card
      testID="platform-sms-card"
      title="Shared SMS"
      right={<LinkText label="Open SMS" onPress={() => router.push('/platform/sms')} />}
    >
      <Text weight="bold" tabular className="text-[28px] leading-9">
        {smsQ.data?.system.estimated_sms != null
          ? smsQ.data.system.estimated_sms.toLocaleString()
          : '—'}
      </Text>
      <Text className="mb-3 text-[13px] leading-5 text-slate-500">
        texts left on the shared account
      </Text>
      <SmsLine
        dot={waiting.length ? DOT.amber : DOT.grey}
        label="Requests for more texts"
        value={waiting.length}
      />
      <SmsLine dot={low ? DOT.amber : DOT.grey} label="Schools under 200 texts" value={low} />
      <SmsLine
        dot={DOT.grey}
        label="Schools on their own account"
        value={smsSummary(smsRows).selfHosted}
      />
    </Card>
  );

  return (
    <PlatformPage
      title="Overview"
      sub={today()}
      lead={today()}
      action={{
        testID: 'overview-new-school',
        icon: Plus,
        label: 'New school',
        onPress: () => open('new'),
      }}
      onRefresh={refetch}
      refreshing={q.isRefetching}
    >
      {q.isError && !q.data ? (
        <Card>
          <StateMessage
            testID="overview-error"
            icon={TriangleAlert}
            tone="red"
            title="Couldn't load schools"
            text="The server didn't answer. Check your connection and try again. Nothing was changed."
            action={<Button icon={RefreshCw} label="Try again" onPress={() => void q.refetch()} />}
          />
        </Card>
      ) : (
        <>
          <Tiles testID="platform-overview-stats" tiles={tiles} loading={loading} />
          <View className={cn('gap-5', laptop && 'flex-row items-start')}>
            <View style={laptop ? { flex: 2 } : undefined} className="min-w-0 gap-5">
              {needsCard}
              {phone ? null : <LatestActivity />}
            </View>
            <View
              style={laptop ? { flex: 1 } : undefined}
              className={cn('min-w-0 gap-5', !laptop && !phone && 'flex-row items-start')}
            >
              <View style={!laptop && !phone ? { flex: 1 } : undefined}>{smsCard}</View>
              {/* Phones: in the account menu. */}
              {phone ? null : (
                <View style={laptop ? undefined : { flex: 1 }}>
                  <CodeCard />
                </View>
              )}
            </View>
          </View>
        </>
      )}
      {topup.dialogs}
    </PlatformPage>
  );
}

function NeedRow({
  n,
  s,
  first,
  phone,
  onOpen,
  actions,
}: {
  n: NeedItem;
  s: PlatformSchool;
  first: boolean;
  phone: boolean;
  onOpen: () => void;
  actions: React.ReactNode;
}) {
  return (
    <View
      testID={`need-${n.schoolId}-${n.kind}`}
      className={cn(
        'gap-3 py-3.5',
        phone ? 'px-4' : 'flex-row items-center gap-4 px-5',
        !first && 'border-t border-slate-100',
      )}
    >
      <View style={phone ? undefined : { flex: 1 }} className="min-w-0 flex-row items-center gap-4">
        <Logo logo={s.logo} name={s.name} />
        <View className="min-w-0 flex-1">
          <View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <Pressable accessibilityRole="link" onPress={onOpen} className="max-w-full">
              <Text weight="semibold" className="text-[15px] leading-[22px] hover:underline">
                {s.name}
              </Text>
            </Pressable>
            <Pill label={n.label} tone={n.tone} />
          </View>
          <Text className="text-[14px] leading-5 text-slate-500">{n.text}</Text>
        </View>
      </View>
      <View className="flex-row gap-2">{actions}</View>
    </View>
  );
}

/** The last three entries of the Activity page. */
function LatestActivity() {
  const router = useRouter();
  const { activity } = useApi();
  const session = useSession();
  const key = useActivityKey();
  const q = useQuery({
    queryKey: key('latest'),
    queryFn: ({ signal }) => activity.list({}, { page: 1, limit: 3 }, signal),
    staleTime: 10_000,
  });
  const items = q.data?.items ?? [];
  const now = dhakaToday();
  return (
    <Card
      title="Latest activity"
      right={<LinkText label="All activity" onPress={() => router.push('/platform/activity')} />}
      flush
    >
      {items.map((item, i) => {
        const day = dayHeading(dhakaToday(Date.parse(item.at)), now, true);
        return (
          <View
            key={item.id}
            className={cn(
              'flex-row items-center gap-3 px-5 py-2.5',
              i > 0 && 'border-t border-slate-100',
            )}
          >
            <EntryTile item={item} />
            <View className="min-w-0 flex-1">
              <Text weight="semibold" numberOfLines={1} className="text-[14px] leading-5">
                {item.title}
              </Text>
              <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
                {[schoolName(item), detailOf(item), `by ${whoOf(item, session.user?.id).name}`]
                  .filter(Boolean)
                  .join(' · ')
                  .replace('by You', 'by you')}
              </Text>
            </View>
            <Text tabular className="text-[13px] text-slate-500">
              {day.startsWith('Today') ? timeOf(item.at) : day}
            </Text>
          </View>
        );
      })}
      {!items.length ? (
        <Text className="px-5 py-6 text-[14px] text-slate-500">
          {q.isPending ? 'Loading…' : q.isError ? "Couldn't load activity." : 'Nothing yet.'}
        </Text>
      ) : null}
    </Card>
  );
}

function SmsLine({ dot, label, value }: { dot: string; label: string; value: number }) {
  return (
    <View className="h-9 flex-row items-center gap-2.5">
      <Dot color={dot} />
      <Text className="flex-1 text-[14px]">{label}</Text>
      <Text weight="semibold" tabular className="text-[14px]">
        {value}
      </Text>
    </View>
  );
}

function RowSkeleton({ first }: { first: boolean }) {
  return (
    <View
      className={cn(
        'h-[76px] flex-row items-center gap-4 px-5',
        !first && 'border-t border-slate-100',
      )}
    >
      <View className="h-10 w-10 rounded-[10px] bg-slate-200" />
      <View className="flex-1 gap-2">
        <View className="h-3.5 w-2/5 rounded-md bg-slate-200" />
        <View className="h-3 w-3/4 rounded-md bg-slate-200" />
      </View>
    </View>
  );
}
