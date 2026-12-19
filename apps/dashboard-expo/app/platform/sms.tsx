/**
 * SMS (mockup "Super admin panel redesign": SMS). Four counts (shared account, texts handed to
 * schools, waiting requests, schools that need you), the requests for more texts (Add / Decline),
 * and every school's SMS: search, All / Shared / Own account / Needs you, a table on laptops
 * (School, Account, Sender ID, Texts left) and rows on tablets and phones. A school opens its
 * SMS section. Data: GET /api/platform/sms-overview, /api/platform/sms/topup-requests.
 */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ChevronRight, RefreshCw, Search, TriangleAlert } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import {
  Card,
  DOT,
  Dot,
  FilterChips,
  Logo,
  Pill,
  Stat,
  StateMessage,
} from '@/features/platform/kit';
import { filterByName, isLowBalance, smsMode, smsSummary } from '@/features/platform/model';
import { SmsTopupRequests } from '@/features/platform/SmsTopupRequests';
import { usePlatformKey } from '@/features/platform/ui';
import { StudentSearch } from '@/features/students/list/SearchBox';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import type { SmsOverviewRow } from '@/lib/api';
import { cn } from '@/lib/utils';
import { usePlatformApi } from '@/session/ApiProvider';

type Filter = 'all' | 'shared' | 'own' | 'needs';
const needs = (r: SmsOverviewRow) =>
  !r.configured || (!r.self_hosted && isLowBalance(r.estimated_sms));
const matches = (r: SmsOverviewRow, f: Filter) =>
  f === 'all'
    ? true
    : f === 'needs'
      ? needs(r)
      : f === 'own'
        ? smsMode(r) === 'self-hosted'
        : smsMode(r) === 'shared';
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const COL = { account: 150, sender: 170, left: 140, go: 56 } as const;

export default function PlatformSmsScreen() {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const router = useRouter();
  const phone = useBreakpoint() === 'mobile';
  const laptop = useMinWidth('lg');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const q = useQuery({
    queryKey: key('sms-overview'),
    queryFn: ({ signal }) => platform.smsOverview(signal),
    staleTime: 30_000,
  });
  // Same query as the requests card below, so the count and the list agree.
  const waitingQ = useQuery({
    queryKey: key('sms-topups', 'pending'),
    queryFn: ({ signal }) => platform.listTopupRequests('pending', signal),
    staleTime: 30_000,
  });
  const schools = useMemo(
    () => [...(q.data?.schools ?? [])].sort((a, b) => a.school_name.localeCompare(b.school_name)),
    [q.data],
  );
  const summary = smsSummary(schools);
  const waiting = waitingQ.data?.filter((r) => r.status === 'pending').length ?? 0;
  const shared = schools.filter((r) => smsMode(r) === 'shared');
  const handedOut = shared.reduce((sum, r) => sum + (r.estimated_sms ?? 0), 0);
  const low = schools.filter(
    (r) => r.configured && !r.self_hosted && isLowBalance(r.estimated_sms),
  ).length;
  const off = schools.filter((r) => !r.configured).length;
  const searched = filterByName(schools, search, (r) => [r.school_name, r.sender_id ?? '']);
  const rows = searched.filter((r) => matches(r, filter));
  const loading = q.isPending;
  const chips = (
    [
      ['all', 'All'],
      ['shared', 'Shared'],
      ['own', 'Own account'],
      ['needs', 'Needs you'],
    ] as const
  ).map(([id, label]) => ({ id, label, count: schools.filter((r) => matches(r, id)).length }));

  const open = (row: SmsOverviewRow) =>
    router.push({
      pathname: '/platform/schools',
      params: { school: String(row.school_id), tab: 'sms' },
    });

  const left = (r: SmsOverviewRow) =>
    r.self_hosted ? (
      <Text className="text-[14px] text-slate-500">Their own</Text>
    ) : r.estimated_sms == null ? (
      <Text className="text-[14px] text-slate-500">None</Text>
    ) : (
      <View className="flex-row items-center gap-2">
        {isLowBalance(r.estimated_sms) ? <Dot color={DOT.amber} /> : null}
        <Text tabular className="text-[14px]">
          {r.estimated_sms.toLocaleString()}
        </Text>
      </View>
    );
  const account = (r: SmsOverviewRow) =>
    !r.configured ? (
      <Pill label="Not set up" tone="amber" />
    ) : (
      <Text className="text-[14px] text-slate-700">{r.self_hosted ? 'Own account' : 'Shared'}</Text>
    );

  const tiles = [
    {
      label: 'Shared account',
      value: q.data?.system.estimated_sms?.toLocaleString() ?? '—',
      sub: 'texts left',
    },
    {
      label: 'Handed to schools',
      value: handedOut.toLocaleString(),
      sub: `across ${plural(shared.length, 'school')}`,
    },
    {
      label: 'Requests',
      value: waiting,
      sub: waiting ? 'waiting for you' : 'none waiting',
      dot: waiting ? DOT.amber : undefined,
    },
    {
      label: 'Needs you',
      value: summary.needsAttention,
      sub: summary.needsAttention
        ? [low ? `${low} low` : null, off ? `${off} not set up` : null].filter(Boolean).join(', ')
        : 'every school has texts',
      dot: summary.needsAttention ? DOT.amber : undefined,
    },
  ];

  const tools = (
    <View
      className={cn(
        laptop ? 'flex-row items-center gap-4' : 'gap-3',
        !phone && 'border-b border-slate-100 px-5 py-4',
      )}
    >
      <View className={laptop ? 'max-w-[420px] flex-1' : undefined}>
        <StudentSearch
          testID="sms-search"
          label="Search schools"
          placeholder="Search schools or sender ID"
          value={search}
          onChange={setSearch}
          onClear={() => setSearch('')}
        />
      </View>
      {laptop ? <View className="flex-1" /> : null}
      {phone ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="-mx-4"
          contentContainerClassName="px-4"
        >
          <FilterChips testID="sms-filter" items={chips} value={filter} onChange={setFilter} />
        </ScrollView>
      ) : (
        <FilterChips testID="sms-filter" items={chips} value={filter} onChange={setFilter} />
      )}
    </View>
  );

  const list = loading ? (
    <Text className="px-5 py-6 text-[14px] text-slate-500">Loading schools…</Text>
  ) : !rows.length ? (
    <StateMessage
      icon={Search}
      title={search.trim() ? `No school matches "${search.trim()}"` : 'No schools here'}
      action={
        <Button
          variant="outline"
          label={search.trim() ? 'Clear search' : 'Show all'}
          onPress={() => (search.trim() ? setSearch('') : setFilter('all'))}
        />
      }
    />
  ) : laptop ? (
    <View testID="platform-sms-table">
      <View className="h-10 flex-row bg-slate-50">
        <Head label="School" flex />
        <Head label="Account" width={COL.account} />
        <Head label="Sender ID" width={COL.sender} />
        <Head label="Texts left" width={COL.left} right />
        <View style={{ width: COL.go }} />
      </View>
      {rows.map((r) => (
        <Pressable
          key={r.school_id}
          testID={`sms-row-${r.school_id}`}
          accessibilityRole="link"
          onPress={() => open(r)}
          className="h-16 flex-row items-center border-t border-slate-100 hover:bg-slate-50"
        >
          <View style={{ flex: 1 }} className="min-w-0 flex-row items-center gap-3 px-4">
            <Logo logo={r.logo} name={r.school_name} size={36} />
            <Text weight="semibold" numberOfLines={1} className="min-w-0 flex-1 text-[15px]">
              {r.school_name}
            </Text>
          </View>
          <View style={{ width: COL.account }} className="px-4">
            {account(r)}
          </View>
          <View style={{ width: COL.sender }} className="px-4">
            <Text
              numberOfLines={1}
              className={cn('text-[14px]', r.sender_id ? 'text-slate-700' : 'text-slate-400')}
            >
              {r.sender_id || 'None'}
            </Text>
          </View>
          <View style={{ width: COL.left }} className="items-end px-4">
            {left(r)}
          </View>
          <View style={{ width: COL.go }} className="items-end px-4">
            <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
          </View>
        </Pressable>
      ))}
    </View>
  ) : (
    <View testID="platform-sms-table">
      {rows.map((r, i) => (
        <Pressable
          key={r.school_id}
          testID={`sms-row-${r.school_id}`}
          accessibilityRole="link"
          onPress={() => open(r)}
          className={cn(
            'min-h-16 flex-row items-center gap-3 px-4 py-2.5',
            (i > 0 || !phone) && 'border-t border-slate-100',
          )}
        >
          <Logo logo={r.logo} name={r.school_name} />
          <View className="min-w-0 flex-1 gap-1">
            <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-[22px]">
              {r.school_name}
            </Text>
            <View className="flex-row items-center gap-2">
              {account(r)}
              {r.sender_id ? (
                <Text numberOfLines={1} className="shrink text-[13px] text-slate-500">
                  {`· ${r.sender_id}`}
                </Text>
              ) : null}
            </View>
          </View>
          {left(r)}
          <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
        </Pressable>
      ))}
    </View>
  );

  return (
    <PageLayout
      title="SMS"
      description="The shared OneCode account and each school's texts."
      onRefresh={() => {
        void q.refetch();
        void waitingQ.refetch();
      }}
      refreshing={q.isRefetching}
    >
      {q.isError && !q.data ? (
        <Card>
          <StateMessage
            icon={TriangleAlert}
            tone="red"
            title="Couldn't load SMS"
            text="The server didn't answer. Check your connection and try again."
            action={<Button icon={RefreshCw} label="Try again" onPress={() => void q.refetch()} />}
          />
        </Card>
      ) : (
        <>
          {laptop ? (
            <View testID="platform-sms-kpis" className="flex-row gap-4">
              {tiles.map((t) => (
                <Stat key={t.label} {...t} loading={loading} />
              ))}
            </View>
          ) : (
            <View testID="platform-sms-kpis" className={phone ? 'gap-2' : 'gap-4'}>
              {[tiles.slice(0, 2), tiles.slice(2)].map((pair, i) => (
                <View key={i} className={cn('flex-row', phone ? 'gap-2' : 'gap-4')}>
                  {pair.map((t) => (
                    <Stat key={t.label} {...t} loading={loading} compact={phone} />
                  ))}
                </View>
              ))}
            </View>
          )}
          {q.data?.system.message ? (
            <Text className="-mt-3 text-[13px] text-slate-500">{q.data.system.message}</Text>
          ) : null}
          <SmsTopupRequests />
          {phone ? (
            <View className="gap-3">
              {tools}
              <Card flush>{list}</Card>
            </View>
          ) : (
            <Card flush>
              {tools}
              {list}
            </Card>
          )}
        </>
      )}
    </PageLayout>
  );
}

function Head({
  label,
  width,
  flex,
  right,
}: {
  label: string;
  width?: number;
  flex?: boolean;
  right?: boolean;
}) {
  return (
    <View
      style={flex ? { flex: 1 } : { width }}
      className={cn('justify-center px-4', right && 'items-end')}
    >
      <Text weight="semibold" className="text-[12px] uppercase tracking-[0.5px] text-slate-500">
        {label}
      </Text>
    </View>
  );
}
