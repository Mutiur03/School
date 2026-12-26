/**
 * Schools (mockup "Super admin panel redesign 2"). Without `?school` it is the list: search, the
 * All / On trial / Paid / Needs you chips, and a table (School with its web address, Plan,
 * Students, Used it this week, SMS; tablets without the last two numbers) or rows on phones. A
 * row opens the school (`?school=<id>&tab=<tab>`, the URL the SMS page and Overview link to);
 * `fill` starts its billing form with a paid year or a longer trial.
 */
import { useQuery } from '@tanstack/react-query';
import { usePageState } from '@/navigation/page-memory';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  Building2,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  TriangleAlert,
} from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { StudentSearch } from '@/features/students/list/SearchBox';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { TableRow, type Col } from '@/features/finance/kit';
import { Card, DOT, Dot, FilterChips, Logo, Pill, StateMessage } from '@/features/platform/kit';
import { FilterRow, Head, PlatformPage } from '@/features/platform/look';
import {
  SCHOOL_FILTERS,
  filterByName,
  isLowBalance,
  matchesSchoolFilter,
  parseEditorTab,
  parseSchoolParam,
  planInfo,
  smsBroken,
  type SchoolFilter,
  type SelectedSchool,
} from '@/features/platform/model';
import { SchoolPage, webAddress as domainLabel } from '@/features/platform/SchoolPage';
import { usePlatformKey, usePlatformNeeds } from '@/features/platform/ui';
import { DEFAULT_FILTERS } from '@/lib/api/app-usage';
import type { PlatformSchool, SmsOverviewRow } from '@/lib/api';
import { cn } from '@/lib/utils';
import { usePlatformApi } from '@/session/ApiProvider';

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export default function PlatformSchoolsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ school?: string; tab?: string; fill?: string }>();
  const selected: SelectedSchool = parseSchoolParam(params.school);
  return selected === null ? (
    <SchoolsList
      onOpen={(id) =>
        router.setParams({ school: String(id), tab: id === 'new' ? 'identity' : '', fill: '' })
      }
    />
  ) : (
    <SchoolPage
      selected={selected}
      tab={parseEditorTab(params.tab)}
      tabChosen={!!params.tab}
      fill={params.fill}
    />
  );
}

// ─── List ───────────────────────────────────────────────────────────────────

function SchoolsList({ onOpen }: { onOpen: (id: number | 'new') => void }) {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const phone = useBreakpoint() === 'mobile';
  const laptop = useMinWidth('lg');
  const { schoolsQ: q, smsQ, needIds } = usePlatformNeeds();
  // The App usage page's own query with its first filters: this week's people per school.
  const usageQ = useQuery({
    queryKey: key('app-usage', DEFAULT_FILTERS),
    queryFn: ({ signal }) => platform.appUsage(DEFAULT_FILTERS, signal),
    staleTime: 60_000,
    enabled: laptop,
  });
  const [search, setSearch] = usePageState('search', '');
  const [filter, setFilter] = usePageState<SchoolFilter>('filter', 'all');

  const schools = useMemo(
    () => [...(q.data ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [q.data],
  );
  const sms = useMemo(
    () => new Map((smsQ.data?.schools ?? []).map((r) => [r.school_id, r])),
    [smsQ.data],
  );
  const usage = useMemo(
    () => new Map((usageQ.data?.schools ?? []).map((r) => [r.id, r])),
    [usageQ.data],
  );
  const chips = SCHOOL_FILTERS.map((f) => ({
    ...f,
    count: schools.filter((s) => matchesSchoolFilter(s, f.id, needIds)).length,
  }));
  const searched = useMemo(
    () =>
      filterByName(schools, search, (s) => [
        s.name,
        s.shortName ?? '',
        s.subdomain ?? '',
        s.customDomain ?? '',
        s.eiin ?? '',
      ]),
    [schools, search],
  );
  const rows = searched.filter((s) => matchesSchoolFilter(s, filter, needIds));
  const trials = schools.filter((s) => planInfo(s.subscription).kind === 'trial').length;

  const state = q.isPending
    ? 'loading'
    : q.isError && !q.data
      ? 'error'
      : !schools.length
        ? 'empty'
        : !rows.length
          ? 'nomatch'
          : 'list';

  const searchBox = (
    <StudentSearch
      testID="school-search"
      label="Search schools"
      placeholder={phone ? 'Search schools' : 'Search name, EIIN or web address'}
      value={search}
      onChange={setSearch}
      onClear={() => setSearch('')}
    />
  );
  const chipRow = (
    <FilterChips square testID="school-filter" items={chips} value={filter} onChange={setFilter} />
  );

  const body =
    state === 'loading' ? (
      <Skeletons phone={phone} />
    ) : state === 'error' ? (
      <StateMessage
        testID="schools-error"
        icon={TriangleAlert}
        tone="red"
        title="Couldn't load schools"
        text="The server didn't answer. Check your connection and try again."
        action={<Button icon={RefreshCw} label="Try again" onPress={() => void q.refetch()} />}
      />
    ) : state === 'empty' ? (
      <StateMessage
        testID="schools-empty"
        icon={Building2}
        title="No schools yet"
        text="Create the first school with its first admin and a free trial. You can set billing and SMS once it exists."
        action={<Button icon={Plus} label="New school" onPress={() => onOpen('new')} />}
      />
    ) : state === 'nomatch' ? (
      <StateMessage
        testID="schools-nomatch"
        icon={Search}
        title={search.trim() ? `No school matches "${search.trim()}"` : 'No schools here'}
        text={
          search.trim()
            ? 'Search looks at name, short name, EIIN and web address.'
            : 'No school fits this filter right now.'
        }
        action={
          <Button
            variant="outline"
            label={search.trim() ? 'Clear search' : 'Show all'}
            onPress={() => (search.trim() ? setSearch('') : setFilter('all'))}
          />
        }
      />
    ) : phone ? (
      rows.map((s, i) => (
        <PhoneRow key={s.id} s={s} sms={sms.get(s.id)} first={i === 0} onOpen={onOpen} />
      ))
    ) : (
      <Table rows={rows} sms={sms} usage={usage} laptop={laptop} onOpen={onOpen} />
    );

  const count =
    state === 'loading'
      ? 'Loading schools…'
      : `${plural(schools.length, 'school')}${trials ? ` · ${trials} on free trial` : ''}`;
  return (
    <PlatformPage
      title="Schools"
      scrollKey="list"
      sub={count}
      lead={count}
      action={{
        testID: 'school-new',
        icon: Plus,
        label: 'New school',
        onPress: () => onOpen('new'),
      }}
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      <View className="gap-4">
        {state !== 'empty' ? (
          <View className={laptop ? 'flex-row items-center gap-2' : 'gap-3'}>
            <View className={laptop ? 'max-w-[340px] flex-1' : undefined}>{searchBox}</View>
            <FilterRow>{chipRow}</FilterRow>
          </View>
        ) : null}
        <Card flush testID="school-list">
          {body}
        </Card>
      </View>
    </PlatformPage>
  );
}

const LAPTOP_COLS: readonly Col[] = [
  { label: 'School', w: 36 },
  { label: 'Plan', w: 21 },
  { label: 'Students', w: 11, right: true },
  { label: 'Used it this week', w: 14, right: true },
  { label: 'SMS', w: 14 },
  { label: '', w: 4 },
];
const TABLET_COLS: readonly Col[] = [
  { label: 'School', w: 46 },
  { label: 'Plan', w: 30 },
  { label: 'SMS', w: 19 },
  { label: '', w: 5 },
];
const GO = <Icon key="go" icon={ChevronRight} size={18} rawColor="#94a3b8" />;

function TextsLeft({ r }: { r?: SmsOverviewRow }) {
  if (!r) return <Text className="text-[14px] text-slate-400">—</Text>;
  if (smsBroken(r)) return <Pill label="Isn't working" tone="red" />;
  if (!r.configured) return <Pill label="Not set up" tone="amber" />;
  if (r.estimated_sms === null) return <Text className="text-[14px] text-slate-500">Unknown</Text>;
  return (
    <View className="flex-row items-center gap-2">
      {!r.self_hosted && isLowBalance(r.estimated_sms) ? <Dot color={DOT.amber} /> : null}
      <Text tabular numberOfLines={1} className="text-[14px]">
        {`${r.estimated_sms.toLocaleString()} left`}
      </Text>
    </View>
  );
}

function Table({
  rows,
  sms,
  usage,
  laptop,
  onOpen,
}: {
  rows: PlatformSchool[];
  sms: Map<number, SmsOverviewRow>;
  usage: Map<number, { peopleThisWeek: number; people: number }>;
  laptop: boolean;
  onOpen: (id: number) => void;
}) {
  const cols = laptop ? LAPTOP_COLS : TABLET_COLS;
  return (
    <View>
      <Head cols={cols} />
      {rows.map((s) => {
        const plan = planInfo(s.subscription);
        const u = usage.get(s.id);
        const name = (
          <View key="n" className="flex-row items-center gap-3">
            <Logo logo={s.logo} name={s.name} />
            <View className="min-w-0 flex-1">
              <Text weight="semibold" className="text-[15px] leading-5">
                {s.name}
              </Text>
              <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
                {domainLabel(s)}
              </Text>
            </View>
          </View>
        );
        const pill = <Pill key="p" label={plan.label} tone={plan.tone} />;
        const left = <TextsLeft key="s" r={sms.get(s.id)} />;
        return (
          <TableRow
            key={s.id}
            testID={`school-row-${s.id}`}
            cols={cols}
            height={64}
            button
            label={`${s.name}, ${plan.label}`}
            onPress={() => onOpen(s.id)}
            cells={
              laptop
                ? [
                    name,
                    pill,
                    s.students?.toLocaleString() ?? '—',
                    u?.people ? `${Math.round((u.peopleThisWeek / u.people) * 100)}%` : '—',
                    left,
                    GO,
                  ]
                : [name, pill, left, GO]
            }
          />
        );
      })}
    </View>
  );
}

function PhoneRow({
  s,
  sms,
  first,
  onOpen,
}: {
  s: PlatformSchool;
  sms?: SmsOverviewRow;
  first: boolean;
  onOpen: (id: number) => void;
}) {
  const plan = planInfo(s.subscription);
  return (
    <Pressable
      testID={`school-row-${s.id}`}
      accessibilityRole="link"
      accessibilityLabel={`${s.name}, ${plan.label}`}
      onPress={() => onOpen(s.id)}
      className={cn(
        'min-h-[68px] flex-row items-center gap-3 px-4 py-2.5',
        !first && 'border-t border-slate-100',
      )}
    >
      <Logo logo={s.logo} name={s.name} />
      <View className="min-w-0 flex-1">
        <Text weight="semibold" className="mb-1 text-[15px] leading-5">
          {s.name}
        </Text>
        <View className="flex-row flex-wrap gap-1.5">
          <Pill label={plan.label} tone={plan.tone} />
          {sms && smsBroken(sms) ? <Pill label="SMS isn't working" tone="red" /> : null}
        </View>
      </View>
      <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
    </Pressable>
  );
}

function Skeletons({ phone }: { phone: boolean }) {
  return (
    <View testID="schools-loading">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <View
          key={i}
          className={cn(
            'flex-row items-center gap-3 px-4',
            phone ? 'h-[76px]' : 'h-16',
            i > 0 && 'border-t border-slate-100',
          )}
        >
          <View className="h-10 w-10 rounded-[10px] bg-slate-200" />
          <View className="flex-1 gap-2">
            <View className="h-3.5 w-2/5 rounded-md bg-slate-200" />
            <View className="h-3 w-1/4 rounded-md bg-slate-200" />
          </View>
        </View>
      ))}
    </View>
  );
}
