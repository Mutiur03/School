/**
 * SMS (mockup "Super admin panel redesign 2": SMS). Four counts (shared account, texts handed to
 * schools, waiting requests, schools that need you), the requests for more texts (Add / Decline),
 * and every school's SMS: search, All / Shared / Own account / Needs you, a table on laptops
 * (School, Account, Sender ID, Texts left) and rows on tablets and phones. A school opens its
 * SMS section. Data: GET /api/platform/sms-overview, /api/platform/sms/topup-requests.
 */
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ChevronRight, RefreshCw, Search, TriangleAlert } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { Card, DOT, Dot, FilterChips, Logo, Pill, StateMessage } from '@/features/platform/kit';
import { FilterRow, Head, Note, PlatformPage, Tiles } from '@/features/platform/look';
import {
  filterByName,
  isLowBalance,
  senderText,
  smsBroken,
  smsMode,
  smsNeedsYou,
  smsSummary,
} from '@/features/platform/model';
import { TableRow, type Col } from '@/features/finance/kit';
import { SmsTopupRequests } from '@/features/platform/SmsTopupRequests';
import { useSmsOverview, useTopupRequests } from '@/features/platform/ui';
import { StudentSearch } from '@/features/students/list/SearchBox';
import { useMinWidth } from '@/hooks/useBreakpoint';
import type { SmsOverviewRow } from '@/lib/api';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'shared' | 'own' | 'needs';
const matches = (r: SmsOverviewRow, f: Filter) =>
  f === 'all'
    ? true
    : f === 'needs'
      ? smsNeedsYou(r)
      : f === 'own'
        ? smsMode(r) === 'self-hosted'
        : smsMode(r) === 'shared';
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const COLS: readonly Col[] = [
  { label: 'School', w: 42 },
  { label: 'Account', w: 17 },
  { label: 'Sender ID', w: 19 },
  { label: 'Texts left', w: 17, right: true },
  { label: '', w: 5 },
];

export default function PlatformSmsScreen() {
  const router = useRouter();
  const laptop = useMinWidth('lg');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const q = useSmsOverview();
  const waitingQ = useTopupRequests();
  const schools = useMemo(
    () => [...(q.data?.schools ?? [])].sort((a, b) => a.school_name.localeCompare(b.school_name)),
    [q.data],
  );
  const summary = smsSummary(schools);
  const waiting = waitingQ.data?.filter((r) => r.status === 'pending').length ?? 0;
  const shared = schools.filter((r) => smsMode(r) === 'shared');
  const handedOut = shared.reduce((sum, r) => sum + (r.estimated_sms ?? 0), 0);
  const low = shared.filter((r) => isLowBalance(r.estimated_sms)).length;
  const off = schools.filter((r) => !r.configured).length;
  const broken = schools.filter(smsBroken).length;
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
    smsBroken(r) ? (
      <Pill label="Isn't working" tone="red" />
    ) : r.estimated_sms == null ? (
      <Text className="text-[14px] text-slate-500">{r.configured ? 'Unknown' : '—'}</Text>
    ) : (
      <View className="flex-row items-center gap-2">
        {!r.self_hosted && isLowBalance(r.estimated_sms) ? <Dot color={DOT.amber} /> : null}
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
      label: 'Given to schools',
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
        ? [
            broken ? `${broken} not working` : null,
            low ? `${low} low` : null,
            off ? `${off} not set up` : null,
          ]
            .filter(Boolean)
            .join(', ')
        : 'every school has texts',
      dot: summary.needsAttention ? DOT.amber : undefined,
    },
  ];

  const tools = (
    <View className={laptop ? 'flex-row items-center gap-2' : 'gap-3'}>
      <View className={laptop ? 'max-w-[340px] flex-1' : undefined}>
        <StudentSearch
          testID="sms-search"
          label="Search schools"
          placeholder="Search schools or sender ID"
          value={search}
          onChange={setSearch}
          onClear={() => setSearch('')}
        />
      </View>
      <FilterRow>
        <FilterChips square testID="sms-filter" items={chips} value={filter} onChange={setFilter} />
      </FilterRow>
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
      <Head cols={COLS} />
      {rows.map((r) => (
        <TableRow
          key={r.school_id}
          testID={`sms-row-${r.school_id}`}
          cols={COLS}
          height={60}
          button
          onPress={() => open(r)}
          cells={[
            <View key="s" className="flex-row items-center gap-3">
              <Logo logo={r.logo} name={r.school_name} size={36} />
              <Text weight="semibold" className="min-w-0 flex-1 text-[15px] leading-5">
                {r.school_name}
              </Text>
            </View>,
            <View key="a">{account(r)}</View>,
            senderText(r.sender_id),
            <View key="l">{left(r)}</View>,
            <Icon key="g" icon={ChevronRight} size={18} rawColor="#94a3b8" />,
          ]}
        />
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
            i > 0 && 'border-t border-slate-100',
          )}
        >
          <Logo logo={r.logo} name={r.school_name} />
          <View className="min-w-0 flex-1 gap-1">
            <Text weight="semibold" className="text-[15px] leading-5">
              {r.school_name}
            </Text>
            <View className="flex-row items-center gap-2">
              {account(r)}
              {r.sender_id ? (
                <Text numberOfLines={1} className="shrink text-[13px] text-slate-500">
                  {`· ${senderText(r.sender_id)}`}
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
    <PlatformPage
      title="SMS"
      sub="Shared account and schools"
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
          <Tiles testID="platform-sms-kpis" tiles={tiles} loading={loading} />
          {q.data?.system.estimated_sms == null && q.data?.system.message ? (
            <Note
              tone="red"
              icon={TriangleAlert}
              title="Couldn't read the shared account"
              text={q.data.system.message}
            />
          ) : null}
          <SmsTopupRequests />
          <View className="gap-4">
            {tools}
            <Card flush>{list}</Card>
          </View>
        </>
      )}
    </PlatformPage>
  );
}
