/**
 * Schools (mockup "Super admin panel redesign": Laptop/Tablet/Phone schools). Without `?school`
 * it is the list: search, the All / On trial / Paid / Needs you chips, and a table on laptops
 * (School, Web address, Plan, SMS), a two-column table on tablets and rows on phones. A row
 * opens the school (`?school=<id>&tab=<tab>`, the URL the SMS page and Overview link to), which
 * shows the school editor; switching away from unsaved edits asks first.
 */
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Fab } from '@/components/ui/Fab';
import { Icon } from '@/components/ui/Icon';
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  TriangleAlert,
} from '@/components/ui/icons';
import { SectionCard } from '@/components/ui/SectionCard';
import { Text } from '@/components/ui/Text';
import { StudentSearch } from '@/features/students/list/SearchBox';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { Card, FilterChips, Logo, Pill, StateMessage } from '@/features/platform/kit';
import {
  CREATE_TABS,
  SCHOOL_FILTERS,
  filterByName,
  matchesSchoolFilter,
  needsList,
  parseEditorTab,
  parseSchoolParam,
  planInfo,
  type EditorTab,
  type SchoolFilter,
  type SelectedSchool,
} from '@/features/platform/model';
import { SchoolEditor } from '@/features/platform/SchoolEditor';
import { useConfirmGate, usePlatformKey, usePlatformSchools } from '@/features/platform/ui';
import type { PlatformSchool, SmsOverviewRow } from '@/lib/api';
import { cn } from '@/lib/utils';
import { usePlatformApi } from '@/session/ApiProvider';

const domainLabel = (s: PlatformSchool) =>
  s.customDomain || (s.subdomain ? `${s.subdomain} (subdomain)` : 'No web address');
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export default function PlatformSchoolsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ school?: string; tab?: string }>();
  const selected: SelectedSchool = parseSchoolParam(params.school);
  return selected === null ? (
    <SchoolsList onOpen={(id) => router.setParams({ school: String(id), tab: 'identity' })} />
  ) : (
    <SchoolPage selected={selected} tab={parseEditorTab(params.tab)} />
  );
}

// ─── List ───────────────────────────────────────────────────────────────────

function SchoolsList({ onOpen }: { onOpen: (id: number | 'new') => void }) {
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
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SchoolFilter>('all');

  const schools = useMemo(
    () => [...(q.data ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [q.data],
  );
  const sms = useMemo(
    () => new Map((smsQ.data?.schools ?? []).map((r) => [r.school_id, r])),
    [smsQ.data],
  );
  const needIds = useMemo(
    () => new Set(needsList(schools, smsQ.data?.schools ?? []).map((n) => n.schoolId)),
    [schools, smsQ.data],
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
      placeholder={phone ? 'Search schools' : 'Search name, short name, EIIN or web address'}
      value={search}
      onChange={setSearch}
      onClear={() => setSearch('')}
    />
  );
  const chipRow = (
    <FilterChips testID="school-filter" items={chips} value={filter} onChange={setFilter} />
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
      rows.map((s, i) => <PhoneRow key={s.id} s={s} first={i === 0} onOpen={onOpen} />)
    ) : (
      <Table rows={rows} sms={sms} laptop={laptop} onOpen={onOpen} />
    );

  return (
    <PageLayout
      title="Schools"
      description={
        state === 'loading'
          ? 'Loading schools…'
          : `${plural(schools.length, 'school')}${trials ? ` · ${trials} on free trial` : ''}`
      }
      actions={
        phone ? undefined : (
          <Button
            testID="school-new"
            icon={Plus}
            label="New school"
            onPress={() => onOpen('new')}
          />
        )
      }
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
      footer={
        phone && state !== 'empty' ? (
          <Fab testID="school-new" label="New school" onPress={() => onOpen('new')} />
        ) : undefined
      }
    >
      {phone ? (
        <View className="gap-3">
          {state !== 'empty' ? (
            <>
              {searchBox}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="-mx-4"
                contentContainerClassName="px-4"
              >
                {chipRow}
              </ScrollView>
            </>
          ) : null}
          <Card flush testID="school-list">
            {body}
          </Card>
        </View>
      ) : (
        <Card flush testID="school-list">
          {state !== 'empty' ? (
            <View
              className={cn(
                'border-b border-slate-100 px-5 py-4',
                laptop ? 'flex-row items-center gap-4' : 'gap-3',
              )}
            >
              <View className={laptop ? 'max-w-[420px] flex-1' : undefined}>{searchBox}</View>
              {laptop ? <View className="flex-1" /> : null}
              {chipRow}
            </View>
          ) : null}
          {body}
        </Card>
      )}
    </PageLayout>
  );
}

const COL = { web: 220, plan: 230, sms: 130, go: 56, tabletPlan: 200 } as const;

function HeadCell({ label, width, flex }: { label: string; width?: number; flex?: boolean }) {
  return (
    <View style={flex ? { flex: 1 } : { width }} className="justify-center px-4">
      <Text weight="semibold" className="text-[12px] uppercase tracking-[0.5px] text-slate-500">
        {label}
      </Text>
    </View>
  );
}

function Table({
  rows,
  sms,
  laptop,
  onOpen,
}: {
  rows: PlatformSchool[];
  sms: Map<number, SmsOverviewRow>;
  laptop: boolean;
  onOpen: (id: number) => void;
}) {
  return (
    <View>
      <View className="h-10 flex-row bg-slate-50">
        <HeadCell label="School" flex />
        {laptop ? <HeadCell label="Web address" width={COL.web} /> : null}
        <HeadCell label="Plan" width={laptop ? COL.plan : COL.tabletPlan} />
        {laptop ? <HeadCell label="SMS" width={COL.sms} /> : null}
        <View style={{ width: laptop ? COL.go : 48 }} />
      </View>
      {rows.map((s) => {
        const plan = planInfo(s.subscription);
        const r = sms.get(s.id);
        return (
          <Pressable
            key={s.id}
            testID={`school-row-${s.id}`}
            accessibilityRole="link"
            accessibilityLabel={`${s.name}, ${plan.label}`}
            onPress={() => onOpen(s.id)}
            className="h-16 flex-row items-center border-t border-slate-100 hover:bg-slate-50"
          >
            <View style={{ flex: 1 }} className="min-w-0 flex-row items-center gap-3 px-4">
              <Logo logo={s.logo} name={s.name} />
              <View className="min-w-0 flex-1">
                <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-[22px]">
                  {s.name}
                </Text>
                <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
                  {laptop ? (s.shortName ?? '') : domainLabel(s)}
                </Text>
              </View>
            </View>
            {laptop ? (
              <View style={{ width: COL.web }} className="px-4">
                <Text numberOfLines={1} className="text-[14px] text-slate-700">
                  {domainLabel(s)}
                </Text>
              </View>
            ) : null}
            <View style={{ width: laptop ? COL.plan : COL.tabletPlan }} className="px-4">
              <Pill label={plan.label} tone={plan.tone} />
            </View>
            {laptop ? (
              <View style={{ width: COL.sms }} className="px-4">
                {!r ? (
                  <Text className="text-[14px] text-slate-400">—</Text>
                ) : !r.configured ? (
                  <Pill label="Not set up" tone="amber" />
                ) : (
                  <Text className="text-[14px] text-slate-700">
                    {r.self_hosted ? 'Own account' : 'Shared'}
                  </Text>
                )}
              </View>
            ) : null}
            <View style={{ width: laptop ? COL.go : 48 }} className="items-end px-4">
              <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function PhoneRow({
  s,
  first,
  onOpen,
}: {
  s: PlatformSchool;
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
        'min-h-[76px] flex-row items-center gap-3 px-4 py-2.5',
        !first && 'border-t border-slate-100',
      )}
    >
      <Logo logo={s.logo} name={s.name} />
      <View className="min-w-0 flex-1">
        <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-[22px]">
          {s.name}
        </Text>
        <Text numberOfLines={1} className="mb-1 text-[13px] leading-[18px] text-slate-500">
          {domainLabel(s)}
        </Text>
        <Pill label={plan.label} tone={plan.tone} />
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

// ─── One school (the editor; redesigned in the next change) ─────────────────

function SchoolPage({
  selected,
  tab,
}: {
  selected: Exclude<SelectedSchool, null>;
  tab: EditorTab;
}) {
  const router = useRouter();
  const q = usePlatformSchools();
  const confirm = useConfirmGate();
  const dirty = useRef(false);
  const onDirtyChange = useCallback((d: boolean) => {
    dirty.current = d;
  }, []);
  const school =
    typeof selected === 'number' ? (q.data?.find((s) => s.id === selected) ?? null) : null;
  const missing = typeof selected === 'number' && !q.isPending && !school;

  const go = useCallback(
    (next: SelectedSchool, nextTab: EditorTab) =>
      router.setParams({ school: next === null ? '' : String(next), tab: nextTab }),
    [router],
  );
  const back = () => {
    if (!dirty.current) {
      go(null, 'identity');
      return;
    }
    confirm.ask(
      {
        title: 'Discard unsaved changes?',
        message: 'You have unsaved changes to this school. Leave without saving?',
        confirmLabel: 'Discard',
        tone: 'destructive',
      },
      async () => {
        dirty.current = false;
        go(null, 'identity');
      },
    );
  };

  return (
    <PageLayout
      title={selected === 'new' ? 'New school' : (school?.name ?? 'School')}
      description={
        selected === 'new'
          ? 'Create a school with its first admin and a free trial.'
          : school
            ? domainLabel(school)
            : undefined
      }
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      <Pressable
        accessibilityRole="link"
        onPress={back}
        className="-mt-4 flex-row items-center gap-1 self-start py-1"
        testID="school-back"
      >
        <Icon icon={ChevronLeft} size={16} rawColor="#475569" />
        <Text className="text-[14px] text-slate-600">All schools</Text>
      </Pressable>
      {missing ? (
        <SectionCard title="School not found">
          <Text size="sm" color="mutedForeground">
            This school no longer exists or you can&apos;t open it.
          </Text>
        </SectionCard>
      ) : selected === 'new' || school ? (
        <SectionCard>
          <SchoolEditor
            key={String(selected)}
            school={selected === 'new' ? null : school}
            tab={selected === 'new' && !CREATE_TABS.has(tab) ? 'identity' : tab}
            onTab={(t) => go(selected, t)}
            confirm={confirm}
            onCreated={(id) => {
              dirty.current = false;
              go(id, 'billing');
            }}
            onDirtyChange={onDirtyChange}
          />
        </SectionCard>
      ) : null}
      {confirm.dialog}
    </PageLayout>
  );
}
