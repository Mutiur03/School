/**
 * Events (holidays and events mockup, Dec 18): "3 upcoming · 41 past", New event, Upcoming / Past
 * / All tabs with counts and one search over title, place and details.
 * - laptop: the list beside the picked event (the first upcoming one by default).
 * - tablet: the list; tapping an event opens it as its own view with a back button.
 * - phone: each event a card (under its photo when it has one), a floating New event button and
 *   the same event view.
 * Upcoming ends with the last past event and a link to Past; Past is grouped by month; Past and
 * All are paged 25 at a time.
 * Live data: GET/POST/PATCH/DELETE /api/events. Photos and notices upload to R2 through a
 * presigned URL.
 */
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Fab } from '@/components/ui/Fab';
import { ArrowLeft, ChevronLeft, ChevronRight, Plus, Search, XIcon } from '@/components/ui/icons';
import { RowMenu } from '@/components/ui/RowMenu';
import { SearchInput } from '@/components/ui/SearchInput';
import { ErrorState } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { EventForm } from '@/features/events/EventForm';
import {
  Bone,
  EventDetailSkeleton,
  EventListSkeleton,
  NoEvents,
  NoMatch,
  NoPast,
  NoUpcoming,
  SearchSkeleton,
} from '@/features/events/EventStates';
import {
  EventDetail,
  EventRow,
  EventTabs,
  PhoneEventCard,
  eventMenu,
} from '@/features/events/EventList';
import { pageOf, rangeLabel, splitEvents, tabEvents, type EventTab } from '@/features/events/model';
import { byMonth, shortDay, todayYmd } from '@/features/holidays/model';
import { useWeeklyOffDays } from '@/features/school/weekly-off';
import { MONTHS } from '@/features/student/format';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import type { EventInput, SchoolEvent } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';

const LIMIT = 25;

function MonthBand({ month, year }: { month: number; year: number }) {
  return (
    <View className="border-border border-t bg-slate-50 px-4 pb-1.5 pt-3 dark:bg-slate-900">
      <Text weight="bold" accessibilityRole="header" className="text-sm">
        {`${MONTHS[month]} ${year}`}
      </Text>
    </View>
  );
}

export default function EventsScreen() {
  const { events } = useApi();
  const { resolution } = useTenant();
  const { days: offDays } = useWeeklyOffDays();
  const today = todayYmd();
  const laptop = useMinWidth('lg');
  const phone = useBreakpoint() === 'mobile';
  const [tab, setTab] = useState<EventTab>('upcoming');
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [viewId, setViewId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SchoolEvent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SchoolEvent | null>(null);

  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'events'),
    queryFn: ({ signal }) => events.list(signal),
    staleTime: 30_000,
  });
  const all = useMemo(() => q.data ?? [], [q.data]);
  const { upcoming, past } = useMemo(() => splitEvents(all, today), [all, today]);
  const rows = useMemo(() => tabEvents(all, tab, search, today), [all, tab, search, today]);
  const paged = pageOf(rows, page, LIMIT);
  const counts = { upcoming: upcoming.length, past: past.length, all: all.length };
  const grouped = tab === 'past' ? byMonth(paged.rows) : null;

  // Laptop: the picked event, or the first upcoming one on the Upcoming tab.
  const picked =
    all.find((e) => e.id === pickedId) ?? (tab === 'upcoming' ? (paged.rows[0] ?? null) : null);
  const viewing = laptop ? null : (all.find((e) => e.id === viewId) ?? null);

  // Android back closes the event view first.
  useEffect(() => {
    if (!viewing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setViewId(null);
      return true;
    });
    return () => sub.remove();
  }, [viewing]);

  const changeTab = (t: EventTab) => {
    setTab(t);
    setPage(1);
    setPickedId(null);
  };
  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (e: SchoolEvent) => {
    setEditing(e);
    setFormOpen(true);
  };
  const press = (e: SchoolEvent) => (laptop ? setPickedId(e.id) : setViewId(e.id));

  const save = useAdminMutation({
    mutationFn: (v: { id: number | null; input: EventInput }) =>
      v.id ? events.update(v.id, v.input) : events.create(v.input),
    invalidate: [['events'], ['dashboard']],
    success: () => (editing ? 'Event saved' : 'Event created'),
    failure: editing ? 'Couldn’t save the event' : 'Couldn’t create the event',
    onSuccess: () => {
      setFormOpen(false);
      setEditing(null);
    },
  });
  const remove = useAdminMutation({
    mutationFn: (id: number) => events.remove(id),
    invalidate: [['events'], ['dashboard']],
    success: 'Event deleted',
    failure: 'Couldn’t delete the event',
    onSuccess: () => {
      if (deleteTarget?.id === viewId) setViewId(null);
      if (deleteTarget?.id === pickedId) setPickedId(null);
      setDeleteTarget(null);
    },
  });

  const loading = q.isPending;
  const none = !loading && !q.isError && all.length === 0;
  const query = search.trim();
  const description = loading ? (
    <Bone width={120} height={12} strong />
  ) : none ? (
    'No events yet'
  ) : (
    `${upcoming.length.toLocaleString()} upcoming · ${past.length.toLocaleString()} past`
  );

  const rowProps = {
    today,
    offDays,
    onPress: press,
    onEdit: openEdit,
    onDelete: setDeleteTarget,
  };

  const searchBox = (
    <SearchInput
      value={search}
      onChangeText={(v) => {
        setSearch(v);
        setPage(1);
      }}
      placeholder="Search title, place or details"
      label="Search events"
      testID="events-search"
      full
    />
  );

  const clearSearch = () => {
    setSearch('');
    setPage(1);
  };
  const lastPast = past[0];
  const empty = none ? (
    <NoEvents onNew={openNew} />
  ) : query ? (
    <NoMatch query={query} total={all.length} onClear={clearSearch} />
  ) : tab === 'upcoming' ? (
    <NoUpcoming
      last={lastPast ? { title: lastPast.title, day: shortDay(lastPast.date) } : null}
      onNew={openNew}
      onPast={() => changeTab('past')}
    />
  ) : (
    <NoPast onUpcoming={() => changeTab('upcoming')} />
  );
  // Rows (or their loading shapes) to show; otherwise one of the messages above.
  const hasRows = loading || paged.rows.length > 0;

  const pager =
    rows.length > LIMIT ? (
      <View className="border-border flex-row items-center justify-between gap-2 border-t px-4 py-3">
        <Text tabular className="text-[13px] text-slate-500">
          {rangeLabel(paged.page, LIMIT, rows.length)}
        </Text>
        <View className="flex-row gap-2">
          <Button
            variant="outline"
            icon={ChevronLeft}
            label="Previous"
            disabled={paged.page <= 1}
            onPress={() => setPage(paged.page - 1)}
          />
          <Button
            variant="outline"
            icon={ChevronRight}
            iconPosition="end"
            label="Next"
            disabled={paged.page >= paged.totalPages}
            onPress={() => setPage(paged.page + 1)}
          />
        </View>
      </View>
    ) : null;

  const upcomingFoot =
    tab === 'upcoming' && !query && lastPast && paged.rows.length ? (
      <View className="flex-row flex-wrap border-t border-slate-100 px-4 py-3.5 dark:border-slate-800">
        <Text className="text-[13px] text-slate-500">
          {`Last event: ${lastPast.title}, ${shortDay(lastPast.date)}. `}
        </Text>
        <Pressable accessibilityRole="link" onPress={() => changeTab('past')}>
          <Text className="text-[13px] text-blue-700 underline">See past events</Text>
        </Pressable>
      </View>
    ) : null;

  const listRows = grouped
    ? grouped.map((g) => (
        <View key={g.key}>
          <MonthBand month={g.month} year={g.year} />
          {g.items.map((e) => (
            <EventRow
              key={e.id}
              e={e}
              first
              selected={laptop && picked?.id === e.id}
              {...rowProps}
            />
          ))}
        </View>
      ))
    : paged.rows.map((e) => (
        <EventRow key={e.id} e={e} selected={laptop && picked?.id === e.id} {...rowProps} />
      ));

  const listCard = (
    <View testID="events" className="border-border bg-card overflow-hidden rounded-[14px] border">
      {none ? null : (
        <>
          <EventTabs tab={tab} counts={counts} onChange={changeTab} loading={loading} />
          <View className="px-4 py-3">{loading ? <SearchSkeleton /> : searchBox}</View>
        </>
      )}
      {loading ? (
        <EventListSkeleton />
      ) : paged.rows.length ? (
        listRows
      ) : (
        <View className={cn(!none && 'border-t border-slate-100 dark:border-slate-800')}>
          {empty}
        </View>
      )}
      {upcomingFoot}
      {pager}
    </View>
  );

  const phoneGroups = grouped ?? [{ key: 'all', month: -1, year: 0, items: paged.rows }];
  const phoneList = (
    <>
      {none ? null : (
        <View className="border-border bg-card overflow-hidden rounded-[14px] border">
          <EventTabs tab={tab} counts={counts} onChange={changeTab} compact loading={loading} />
          {searchOpen ? <View className="p-3">{searchBox}</View> : null}
        </View>
      )}
      {loading ? (
        <EventListSkeleton phone />
      ) : paged.rows.length ? (
        <View testID="events" className="gap-3">
          {phoneGroups.map((g) => (
            <View key={g.key} className="gap-3">
              {g.month >= 0 ? (
                <Text weight="bold" accessibilityRole="header" className="text-sm">
                  {`${MONTHS[g.month]} ${g.year}`}
                </Text>
              ) : null}
              {g.items.map((e) => (
                <PhoneEventCard key={e.id} e={e} {...rowProps} />
              ))}
            </View>
          ))}
        </View>
      ) : (
        <View className="border-border bg-card overflow-hidden rounded-[14px] border">{empty}</View>
      )}
      {upcomingFoot ? (
        <View className="border-border bg-card overflow-hidden rounded-[14px] border">
          {upcomingFoot}
        </View>
      ) : null}
      {pager ? (
        <View className="border-border bg-card overflow-hidden rounded-[14px] border">{pager}</View>
      ) : null}
      {/* Room for the floating New event button. */}
      <View className="h-16" />
    </>
  );

  const body =
    q.isError && !q.data ? (
      <ErrorState
        title="Couldn't load events"
        message={q.error.message}
        onRetry={() => void q.refetch()}
      />
    ) : viewing ? (
      <View className="gap-3">
        <View className="flex-row">
          <Button
            variant="ghost"
            icon={ArrowLeft}
            label="Events"
            onPress={() => setViewId(null)}
            testID="event-back"
          />
        </View>
        <View className="border-border bg-card overflow-hidden rounded-[14px] border">
          <EventDetail
            e={viewing}
            today={today}
            offDays={offDays}
            phone={phone}
            onEdit={openEdit}
            onDelete={setDeleteTarget}
          />
        </View>
      </View>
    ) : laptop && hasRows ? (
      <View className="flex-row items-start gap-6">
        <View className="min-w-0" style={{ flex: 3 }}>
          {listCard}
        </View>
        <View
          className="border-border bg-card min-w-0 overflow-hidden rounded-[14px] border"
          style={{ flex: 2 }}
        >
          {loading ? (
            <EventDetailSkeleton />
          ) : picked ? (
            <EventDetail
              e={picked}
              today={today}
              offDays={offDays}
              onEdit={openEdit}
              onDelete={setDeleteTarget}
            />
          ) : (
            <Text className="px-6 py-10 text-center text-sm text-slate-500">
              Pick an event to see its photo, details and notice.
            </Text>
          )}
        </View>
      </View>
    ) : phone ? (
      phoneList
    ) : (
      listCard
    );

  const actions = viewing ? (
    phone ? (
      <RowMenu title={viewing.title} items={eventMenu(viewing, openEdit, setDeleteTarget)} />
    ) : null
  ) : phone ? (
    none ? null : (
      <Button
        variant="ghost"
        icon={searchOpen ? XIcon : Search}
        accessibilityLabel={searchOpen ? 'Close search' : 'Search events'}
        onPress={() => {
          if (searchOpen) setSearch('');
          setSearchOpen(!searchOpen);
        }}
        testID="events-search-toggle"
      />
    )
  ) : (
    <Button label="New event" icon={Plus} onPress={openNew} testID="new-event" />
  );

  return (
    <View className="flex-1">
      <PageLayout
        title={viewing ? 'Event' : 'Events'}
        description={viewing ? undefined : description}
        actions={actions}
        onRefresh={() => void q.refetch()}
        refreshing={q.isRefetching}
      >
        {body}

        <EventForm
          open={formOpen}
          editing={editing}
          today={today}
          offDays={offDays}
          busy={save.isPending}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSave={(input) => save.mutate({ id: editing?.id ?? null, input })}
        />
        <ConfirmDialog
          open={deleteTarget !== null}
          onClose={() => setDeleteTarget(null)}
          busy={remove.isPending}
          onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
          confirmLabel="Delete event"
          message={`Delete "${deleteTarget?.title ?? 'this event'}"? Its photo and notice are removed too. This can't be undone.`}
        />
      </PageLayout>
      {phone && !viewing && !none ? (
        <Fab label="New event" onPress={openNew} testID="new-event" />
      ) : null}
    </View>
  );
}
