/**
 * Activity (mockup "Activity record"): every save, delete, send and sign-in, newest first, under
 * its day. Admins see their own school; `platform` is the super admin's list of every school.
 * The super admin's days each have their own table, and the same change made again and again is
 * one row that opens into its entries (mockup "Super admin panel redesign 2").
 * A row opens the entry with its old and new values. Phones: cards, filters in a sheet, Show more.
 * Live data: GET /api/activity or /api/platform/activity (read only, kept for a year).
 */
import type { ActivityItem } from '@school/shared-schemas';
import { usePageState } from '@/navigation/page-memory';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  History,
  Search,
  SlidersHorizontal,
  TriangleAlert,
  XIcon,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { FilterSelect, TableHead, TableRow, TwoLine, type Col } from '@/features/finance/kit';
import { Card, Logo, StateMessage } from '@/features/platform/kit';
import { Head } from '@/features/platform/look';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import { useDebounced } from '@/hooks/useDebounced';
import { activityActions, activityAreas } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi, useSession } from '@/session/ApiProvider';
import { EntryRow, EntryTile, FilterSheet, PickDates, schoolName } from './ActivityParts';
import { EntryDetail } from './EntryDetail';
import {
  activeFilters,
  byDay,
  clientText,
  DATE_CHOICES,
  dayHeading,
  detailOf,
  joinRepeats,
  NO_FILTERS,
  rangeText,
  repeatText,
  timeOf,
  today,
  toQuery,
  whoOf,
  type FilterState,
} from './model';
import { useActivityKey } from './queries';

const PAGE = 25;
/** Filters share their own row when it isn't beside the search box. */
const GROW = 'min-w-0 shrink grow basis-0';
const areaLabel = Object.fromEntries(activityAreas) as Record<string, string>;

const SCHOOL_COLS: readonly Col[] = [
  { label: 'Time', w: 11 },
  { label: 'Who', w: 19 },
  { label: 'What', w: 44 },
  { label: 'Area', w: 13 },
  { label: 'Device', w: 13 },
];
const PLATFORM_COLS: readonly Col[] = [
  { label: 'Time', w: 11 },
  { label: 'What', w: 40 },
  { label: 'Who', w: 20 },
  { label: 'School', w: 29 },
];
/** Tablets: without Area and Device, which the entry itself shows. */
const TABLET_COLS: readonly Col[] = [
  { label: 'Time', w: 14 },
  { label: 'Who', w: 25 },
  { label: 'What', w: 61 },
];

const PLATFORM_TABLET_COLS: readonly Col[] = [
  { label: 'Time', w: 14 },
  { label: 'What', w: 56 },
  { label: 'Who', w: 30 },
];

export function ActivityScreen({ platform = false }: { platform?: boolean }) {
  const { activity, platform: platformApi } = useApi();
  const key = useActivityKey();
  const phone = useBreakpoint() === 'mobile';
  /** Tablets and narrow windows: fewer columns, and the filters under the search box. */
  const tablet = !useMinWidth('xl');
  const [text, setText] = usePageState('text', '');
  const [filters, setFilters] = usePageState<FilterState>('filters', NO_FILTERS);
  const [page, setPage] = usePageState('page', 1);
  const [sheet, setSheet] = useState(false);
  const [open, setOpen] = useState<ActivityItem | null>(null);
  const { user } = useSession();
  const me = platform ? user?.id : null;
  /** Repeated entries (by their newest one) that are opened into separate rows. */
  const [split, setSplit] = useState<ReadonlySet<ActivityItem['id']>>(new Set());
  const toggle = (id: ActivityItem['id']) =>
    setSplit((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  /** The rows of a day: a joined row, then its entries when opened. */
  const rowsOf = (list: readonly ActivityItem[]) =>
    (platform ? joinRepeats(list) : list.map((item) => ({ item, more: [] }))).flatMap((g) => {
      const repeats = repeatText(g);
      const isOpen = split.has(g.item.id);
      const head = { key: `${g.item.id}${repeats ? '-all' : ''}`, item: g.item, repeats, isOpen };
      return repeats && isOpen
        ? [
            head,
            ...[g.item, ...g.more].map((item) => ({
              key: String(item.id),
              item,
              repeats: '',
              isOpen: false,
            })),
          ]
        : [head];
    });
  const search = useDebounced(text, 300);
  const now = today();
  const query = toQuery(filters, search, now);

  const patch = (p: Partial<FilterState>) => {
    // "Pick dates" starts from what was showing, not from empty boxes.
    const shown = p.dates === 'pick' ? { from: query.from ?? '', to: query.to ?? '' } : {};
    setFilters((f) => ({ ...f, ...shown, ...p }));
    setPage(1);
  };
  const clear = () => {
    setText('');
    setFilters(NO_FILTERS);
    setPage(1);
  };

  const wideList = useQuery({
    queryKey: key('list', query, page),
    queryFn: ({ signal }) => activity.list(query, { page, limit: PAGE }, signal),
    enabled: !phone,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
  const phoneList = useInfiniteQuery({
    queryKey: key('phone', query),
    queryFn: ({ signal, pageParam }) =>
      activity.list(query, { page: pageParam, limit: PAGE }, signal),
    initialPageParam: 1,
    getNextPageParam: (p) => (p.page * p.limit < p.total ? p.page + 1 : undefined),
    enabled: phone,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
  const people = useQuery({
    queryKey: key('people', filters.school),
    queryFn: ({ signal }) => activity.people(filters.school || undefined, signal),
    staleTime: 60_000,
  });
  const schools = useQuery({
    queryKey: key('schools'),
    queryFn: ({ signal }) => platformApi!.listSchools(signal),
    enabled: platform && !!platformApi,
    staleTime: 60_000,
  });

  const list = phone ? phoneList : wideList;
  // Entries that came in between two pages push older ones onto the next: show each once.
  const items = phone
    ? [
        ...new Map(
          (phoneList.data?.pages ?? []).flatMap((p) => p.items).map((i) => [i.id, i]),
        ).values(),
      ]
    : (wideList.data?.items ?? []);
  const total = phone ? phoneList.data?.pages[0]?.total : wideList.data?.total;
  const used = activeFilters(filters);
  const filtered = used > 0 || text !== '';

  const options = {
    who: [
      { value: 'all', label: 'Everyone' },
      ...(people.data ?? []).map((p) => ({ value: p.key, label: p.name })),
    ],
    area: [
      { value: 'all' as const, label: phone ? 'All areas' : 'All' },
      ...activityAreas.map(([value, label]) => ({ value, label })),
    ],
    action: [
      { value: 'all' as const, label: 'All' },
      ...activityActions.map(([value, label]) => ({ value, label })),
    ],
    school: platform
      ? [
          { value: 0, label: phone ? 'All schools' : 'All' },
          ...(schools.data ?? []).map((s) => ({ value: s.id, label: s.name })),
        ]
      : undefined,
  };

  const searchBox = (
    <Input
      kind="search"
      value={text}
      onChangeText={(t) => {
        setText(t);
        setPage(1);
      }}
      placeholder="Search a name, class or roll"
      accessibilityLabel="Search activity"
      testID="activity-search"
      style={{ height: phone ? 44 : 40, borderRadius: 10, fontSize: phone ? 15 : 14 }}
      leading={<Icon icon={Search} size={phone ? 18 : 16} rawColor="#64748b" />}
      trailing={
        text ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={() => setText('')}
            hitSlop={8}
            className="h-8 w-8 items-center justify-center rounded-full active:opacity-60"
          >
            <Icon icon={XIcon} size={16} rawColor="#64748b" />
          </Pressable>
        ) : undefined
      }
    />
  );

  const empty = filtered ? (
    <StateMessage
      icon={Search}
      testID="empty-state"
      title="Nothing matches"
      text="No activity fits this search and these filters."
      action={
        <Button
          variant="outline"
          size={phone ? 'lg' : 'default'}
          label="Clear filters"
          onPress={clear}
        />
      }
    />
  ) : (
    <StateMessage
      icon={History}
      testID="empty-state"
      title="No activity in the last 7 days"
      text="Saves, deletes and sign-ins show here from now on. Work done before this page existed wasn’t recorded."
    />
  );
  const failed = (
    <StateMessage
      icon={TriangleAlert}
      tone="red"
      title="Couldn’t load the activity"
      text="Check the internet and try again."
      action={
        <Button
          size={phone ? 'lg' : 'default'}
          label="Try again"
          onPress={() => void list.refetch()}
        />
      }
    />
  );
  const loading = Array.from({ length: phone ? 6 : 8 }, (_, i) => (
    <View
      key={i}
      className={cn(
        'flex-row items-center gap-3 px-4',
        phone ? 'h-[84px]' : 'h-16 px-5',
        i > 0 && 'border-t border-slate-100',
      )}
    >
      <Skeleton width={36} height={36} className="rounded-[10px]" />
      <View style={{ flex: 1 }} className="gap-2">
        <Skeleton width="55%" height={14} />
        <Skeleton width="80%" height={12} />
      </View>
    </View>
  ));
  const state =
    list.isError && !list.data ? failed : list.isPending ? loading : items.length ? null : empty;

  const cols = platform
    ? tablet
      ? PLATFORM_TABLET_COLS
      : PLATFORM_COLS
    : tablet
      ? TABLET_COLS
      : SCHOOL_COLS;
  const row = (r: ReturnType<typeof rowsOf>[number], first: boolean) => {
    const { item } = r;
    const who = whoOf(item, me);
    const time = (
      <Text key="t" tabular numberOfLines={1} className="text-[14px] leading-5 text-slate-700">
        {timeOf(item.at)}
      </Text>
    );
    const person = (
      <TwoLine key="w" title={who.name} sub={tablet && platform ? schoolName(item) : who.role} />
    );
    const what = (
      <View key="a" className="flex-row items-center gap-3">
        <EntryTile item={item} />
        <View style={{ flex: 1 }} className="min-w-0">
          <TwoLine title={item.title} sub={r.repeats || detailOf(item)} />
        </View>
        {r.repeats ? (
          <Icon icon={r.isOpen ? ChevronUp : ChevronDown} size={18} rawColor="#64748b" />
        ) : null}
      </View>
    );
    const cells = platform
      ? [
          time,
          what,
          person,
          <View key="s" className="flex-row items-center gap-2.5">
            {item.school ? (
              <Logo
                logo={schools.data?.find((x) => x.id === item.school?.id)?.logo}
                name={item.school.name}
                size={28}
              />
            ) : null}
            <Text className="min-w-0 flex-1 text-[14px] leading-5">{schoolName(item)}</Text>
          </View>,
        ].slice(0, cols.length)
      : tablet
        ? [time, person, what]
        : [time, person, what, areaLabel[item.area] ?? '–', clientText(item)];
    return (
      <TableRow
        key={r.key}
        testID="activity-row"
        cols={cols}
        cells={cells}
        height={64}
        first={first}
        button
        onPress={() => (r.repeats ? toggle(item.id) : setOpen(item))}
      />
    );
  };

  const pager = (
    <View
      className={cn(
        'min-h-[60px] flex-row items-center gap-3 py-2.5',
        !platform && 'border-t border-slate-200 px-5',
      )}
    >
      <Text
        tabular
        style={{ flex: 1 }}
        className="min-w-0 text-[13px] text-slate-500"
        testID="activity-range"
      >
        {rangeText(page, PAGE, items.length, total ?? 0)}
      </Text>
      <Button
        variant="outline"
        icon={ChevronLeft}
        label="Previous"
        disabled={page <= 1 || wideList.isPlaceholderData}
        onPress={() => setPage((p) => Math.max(1, p - 1))}
        testID="activity-previous"
      />
      <Button
        variant="outline"
        label="Next"
        disabled={page * PAGE >= (total ?? 0) || wideList.isPlaceholderData}
        onPress={() => setPage((p) => p + 1)}
        testID="activity-next"
      />
    </View>
  );

  const selects = (
    <>
      {options.school ? (
        <FilterSelect
          label="School"
          value={filters.school}
          options={options.school}
          onChange={(school) => patch({ school, who: 'all' })}
          className={tablet ? GROW : 'w-[150px]'}
          testID="activity-school"
        />
      ) : null}
      <FilterSelect
        label="Who"
        value={filters.who}
        options={options.who}
        onChange={(who) => patch({ who })}
        className={tablet ? GROW : 'w-[160px]'}
        testID="activity-who"
      />
      <FilterSelect
        label="Area"
        value={filters.area ?? 'all'}
        options={options.area}
        onChange={(area) => patch({ area })}
        className={tablet ? GROW : 'w-[130px]'}
        testID="activity-area"
      />
      <FilterSelect
        label="Action"
        value={filters.action ?? 'all'}
        options={options.action}
        onChange={(action) => patch({ action })}
        className={tablet ? GROW : 'w-[130px]'}
        testID="activity-action"
      />
      <FilterSelect
        label="Dates"
        value={filters.dates}
        options={DATE_CHOICES}
        icon={CalendarDays}
        onChange={(dates) => patch({ dates })}
        className={tablet ? GROW : 'w-[180px]'}
        testID="activity-dates"
      />
    </>
  );

  return (
    <PageLayout
      title="Activity"
      hideHeader
      onRefresh={() => void list.refetch()}
      refreshing={list.isRefetching && !(phone && phoneList.isFetchingNextPage)}
    >
      {phone ? (
        <View className="gap-3" testID="activity">
          <View className="flex-row gap-2">
            <View style={{ flex: 1 }} className="min-w-0">
              {searchBox}
            </View>
            <Pressable
              testID="activity-filter"
              accessibilityRole="button"
              accessibilityLabel={used ? `Filters, ${used} on` : 'Filters'}
              onPress={() => setSheet(true)}
              className={cn(
                'h-11 flex-row items-center gap-2 rounded-[10px] border bg-white px-3.5 active:bg-slate-50',
                used ? 'border-slate-900' : 'border-slate-300',
              )}
            >
              <Icon icon={SlidersHorizontal} size={16} rawColor="#0f172a" />
              <Text weight="semibold" className="text-[14px]">
                {used ? `Filters ${used}` : 'Filters'}
              </Text>
            </Pressable>
          </View>
          {state ? (
            <Card flush>{state}</Card>
          ) : (
            byDay(items).map((d) => (
              <View key={d.day} className="gap-2 pt-1">
                <Text
                  weight="semibold"
                  accessibilityRole="header"
                  className="text-[14px] leading-5 text-slate-700"
                >
                  {dayHeading(d.day, now, true)}
                </Text>
                <Card flush>
                  {rowsOf(d.items).map((r, i) => (
                    <EntryRow
                      key={r.key}
                      item={r.item}
                      first={i === 0}
                      platform={platform}
                      me={me}
                      repeats={r.repeats}
                      open={r.isOpen}
                      onPress={() => (r.repeats ? toggle(r.item.id) : setOpen(r.item))}
                    />
                  ))}
                </Card>
              </View>
            ))
          )}
          {!state && phoneList.hasNextPage ? (
            <Button
              variant="outline"
              size="lg"
              label={phoneList.isFetchingNextPage ? 'Loading…' : 'Show more'}
              disabled={phoneList.isFetchingNextPage}
              onPress={() => void phoneList.fetchNextPage()}
              testID="activity-more"
            />
          ) : null}
        </View>
      ) : (
        <View className="gap-4" testID="activity">
          {/* The top bar names the page; phones do without this line. */}
          <Text className="text-[14px] leading-5 text-slate-500">
            {`Every save, delete and sign-in ${
              platform ? 'in every school' : 'at your school'
            }. Entries are kept for 1 year and can’t be edited.`}
          </Text>
          <View className="gap-2">
            {tablet ? (
              <>
                {searchBox}
                <View className="flex-row gap-2">{selects}</View>
              </>
            ) : (
              <View className="flex-row gap-2">
                <View style={{ flex: 1 }} className="min-w-0">
                  {searchBox}
                </View>
                {selects}
              </View>
            )}
            {filters.dates === 'pick' ? (
              <View className="w-[400px] self-end">
                <PickDates filters={filters} onChange={patch} />
              </View>
            ) : null}
          </View>
          {platform && !state ? (
            <>
              {byDay(items).map((d, n) => (
                <View key={d.day} className="gap-2">
                  <Text
                    weight="semibold"
                    accessibilityRole="header"
                    className="text-[15px] leading-[22px]"
                  >
                    {dayHeading(d.day, now)}
                  </Text>
                  <Card flush>
                    {n === 0 ? <Head cols={cols} /> : null}
                    {rowsOf(d.items).map((r, i) => row(r, i === 0 && n > 0))}
                  </Card>
                </View>
              ))}
              {pager}
            </>
          ) : (
            <Card flush>
              {state ?? (
                <>
                  <TableHead cols={cols} />
                  {byDay(items).map((d) => (
                    <View key={d.day}>
                      <View className="border-t border-slate-200 px-5 pb-1 pt-2.5">
                        <Text
                          weight="semibold"
                          accessibilityRole="header"
                          className="text-[13px] leading-[18px] text-slate-700"
                        >
                          {dayHeading(d.day, now)}
                        </Text>
                      </View>
                      {rowsOf(d.items).map((r, i) => row(r, i === 0))}
                    </View>
                  ))}
                  {pager}
                </>
              )}
            </Card>
          )}
        </View>
      )}

      <FilterSheet
        open={sheet && phone}
        onClose={() => setSheet(false)}
        filters={filters}
        options={options}
        onChange={patch}
        onClear={clear}
        total={phoneList.isPlaceholderData ? undefined : total}
      />
      <EntryDetail item={open} platform={platform} onClose={() => setOpen(null)} />
    </PageLayout>
  );
}
