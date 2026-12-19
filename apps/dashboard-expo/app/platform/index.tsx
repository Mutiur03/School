/**
 * Overview (mockup "Super admin panel redesign", Laptop/Tablet/Phone: overview). Four counts
 * (schools, on free trial, paid, needs you), the "Needs you" list (trials ending within 14 days,
 * payment due, locked schools, SMS not set up or low), the shared SMS account and the app
 * sign-in code. Each "Needs you" row opens that school's billing or SMS section.
 * Data: GET /api/platform/schools, /api/platform/sms-overview, /api/platform/sms/topup-requests.
 */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ChevronRight, Plus, RefreshCw, TriangleAlert } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { Card, DOT, Dot, Logo, Pill, Stat, StateMessage } from '@/features/platform/kit';
import {
  fleetStats,
  isLowBalance,
  needsList,
  paidEndingSoon,
  smsSummary,
  type NeedItem,
} from '@/features/platform/model';
import { CodeCard } from '@/features/platform/PlatformCodeDialog';
import { usePlatformKey, usePlatformSchools } from '@/features/platform/ui';
import type { PlatformSchool } from '@/lib/api';
import { cn } from '@/lib/utils';
import { usePlatformApi } from '@/session/ApiProvider';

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
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const phone = useBreakpoint() === 'mobile';
  const laptop = useMinWidth('lg');
  const q = usePlatformSchools();
  const smsQ = useQuery({
    queryKey: key('sms-overview'),
    queryFn: ({ signal }) => platform.smsOverview(signal),
    staleTime: 30_000,
  });
  // Same query as the SMS page's requests card, so the counts agree.
  const waitingQ = useQuery({
    queryKey: key('sms-topups', 'pending'),
    queryFn: ({ signal }) => platform.listTopupRequests('pending', signal),
    staleTime: 30_000,
  });
  const schools = useMemo(() => q.data ?? [], [q.data]);
  const smsRows = useMemo(() => smsQ.data?.schools ?? [], [smsQ.data]);
  const stats = fleetStats(schools);
  const needs = useMemo(() => needsList(schools, smsRows), [schools, smsRows]);
  const byId = useMemo(() => new Map(schools.map((s) => [s.id, s])), [schools]);
  const paid = schools.filter((s) => s.subscription?.status === 'active').length;
  const paidSoon = paidEndingSoon(schools);
  const ownDomain = schools.filter((s) => s.customDomain).length;
  const loading = q.isPending;
  const sms = smsSummary(smsRows);
  const waiting = waitingQ.data?.filter((r) => r.status === 'pending').length ?? 0;
  const low = smsRows.filter(
    (r) => r.configured && !r.self_hosted && isLowBalance(r.estimated_sms),
  ).length;
  const needSchools = new Set(needs.map((n) => n.schoolId)).size;

  const open = (n: NeedItem) =>
    router.push({
      pathname: '/platform/schools',
      params: { school: String(n.schoolId), tab: n.tab },
    });
  const newSchool = () => router.push({ pathname: '/platform/schools', params: { school: 'new' } });

  const tiles = [
    {
      label: 'Schools',
      value: stats.total,
      sub: ownDomain ? `${ownDomain} on their own web address` : '',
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
      sub: paidSoon ? `${plural(paidSoon, 'year')} ending within a month` : 'None ending soon',
    },
    {
      label: 'Needs you',
      value: needSchools,
      dot: needSchools ? DOT.amber : undefined,
      sub: needSchools ? 'Billing and SMS' : 'All clear',
    },
  ];

  const needsCard = (
    <Card
      testID="platform-needs"
      title="Needs you"
      sub={loading ? undefined : needs.length ? plural(needSchools, 'school') : 'Nothing right now'}
      flush
    >
      {loading ? (
        [0, 1, 2].map((i) => <RowSkeleton key={i} first={i === 0} />)
      ) : needs.length ? (
        needs.map((n, i) => {
          const s = byId.get(n.schoolId);
          return s ? (
            <NeedRow
              key={`${n.schoolId}-${n.kind}`}
              n={n}
              s={s}
              first={i === 0}
              phone={phone}
              onOpen={() => open(n)}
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
      right={
        <Button
          variant="ghost"
          size="sm"
          label="Open"
          onPress={() => router.push('/platform/sms')}
        />
      }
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
        dot={waiting ? DOT.amber : DOT.grey}
        label="Requests for more texts"
        value={waiting ? `${waiting} waiting` : 'None'}
      />
      <SmsLine
        dot={low ? DOT.amber : DOT.grey}
        label="Schools under 200 texts"
        value={String(low)}
      />
      <SmsLine dot={DOT.grey} label="Schools on their own account" value={String(sms.selfHosted)} />
    </Card>
  );

  const row = phone ? 'gap-2' : 'gap-4';
  return (
    <PageLayout
      title="Overview"
      description={loading ? 'Loading schools…' : `${today()} · ${plural(stats.total, 'school')}`}
      actions={
        phone ? undefined : (
          <Button testID="overview-new-school" icon={Plus} label="New school" onPress={newSchool} />
        )
      }
      onRefresh={() => {
        void q.refetch();
        void smsQ.refetch();
        void waitingQ.refetch();
      }}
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
          {laptop ? (
            <View testID="platform-overview-stats" className="flex-row gap-4">
              {tiles.map((t) => (
                <Stat key={t.label} {...t} loading={loading} />
              ))}
            </View>
          ) : (
            <View testID="platform-overview-stats" className={row}>
              <View className={cn('flex-row', row)}>
                {tiles.slice(0, 2).map((t) => (
                  <Stat key={t.label} {...t} loading={loading} compact={phone} />
                ))}
              </View>
              <View className={cn('flex-row', row)}>
                {tiles.slice(2).map((t) => (
                  <Stat key={t.label} {...t} loading={loading} compact={phone} />
                ))}
              </View>
            </View>
          )}
          {laptop ? (
            <View className="flex-row items-start gap-6">
              <View style={{ flex: 2 }} className="min-w-0">
                {needsCard}
              </View>
              <View style={{ flex: 1 }} className="min-w-0 gap-6">
                {smsCard}
                <CodeCard />
              </View>
            </View>
          ) : (
            <>
              {needsCard}
              <View className={cn('gap-6', !phone && 'flex-row items-start')}>
                <View style={phone ? undefined : { flex: 1 }} className="min-w-0">
                  {smsCard}
                </View>
                <View style={phone ? undefined : { flex: 1 }} className="min-w-0">
                  <CodeCard />
                </View>
              </View>
            </>
          )}
        </>
      )}
    </PageLayout>
  );
}

function NeedRow({
  n,
  s,
  first,
  phone,
  onOpen,
}: {
  n: NeedItem;
  s: PlatformSchool;
  first: boolean;
  phone: boolean;
  onOpen: () => void;
}) {
  if (phone) {
    return (
      <Pressable
        testID={`need-${n.schoolId}-${n.kind}`}
        accessibilityRole="button"
        accessibilityLabel={`${s.name}: ${n.label}`}
        onPress={onOpen}
        className={cn(
          'min-h-[72px] flex-row items-center gap-3 px-4 py-2.5',
          !first && 'border-t border-slate-100',
        )}
      >
        <Logo logo={s.logo} name={s.name} />
        <View className="min-w-0 flex-1 gap-1">
          <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-[22px]">
            {s.name}
          </Text>
          <Pill label={n.label} tone={n.tone} />
        </View>
        <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
      </Pressable>
    );
  }
  return (
    <View
      testID={`need-${n.schoolId}-${n.kind}`}
      className={cn(
        'min-h-[76px] flex-row items-center gap-4 px-5 py-3',
        !first && 'border-t border-slate-100',
      )}
    >
      <Logo logo={s.logo} name={s.name} />
      <View className="min-w-0 flex-1">
        <View className="flex-row items-center gap-2">
          <Text weight="semibold" numberOfLines={1} className="shrink text-[15px] leading-[22px]">
            {s.name}
          </Text>
          <Pill label={n.label} tone={n.tone} />
        </View>
        <Text numberOfLines={1} className="text-[13px] leading-5 text-slate-500">
          {n.text}
        </Text>
      </View>
      <View style={{ width: 124 }}>
        <Button
          variant="outline"
          label={n.tab === 'sms' ? 'Open SMS' : 'Open billing'}
          onPress={onOpen}
        />
      </View>
    </View>
  );
}

function SmsLine({ dot, label, value }: { dot: string; label: string; value: string }) {
  return (
    <View className="h-9 flex-row items-center gap-2.5">
      <Dot color={dot} />
      <Text className="flex-1 text-[14px]">{label}</Text>
      <Text weight="bold" tabular className="text-[14px]">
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
