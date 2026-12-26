/**
 * Notices for admins, teachers and students, drawn to the "School app notices" mockup.
 * Phones: search, filter chips and the notices in rounded cards by month, a "New notice" button
 * for admins; a notice opens full screen with Edit, Text guardians and Delete under it.
 * Tablets and laptops: the list beside the reader once the content is 900px wide (list 380px
 * from 1100), otherwise the list with the notice opening in its place and a back arrow in the
 * navbar; "New notice" sits in the navbar.
 */
import { PAGE_MAX_WIDTH, PageWidth } from '@/components/layout/PageWidth';
import { usePageState, useScrollMemory } from '@/navigation/page-memory';
import type { UseQueryResult } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Icon } from '@/components/ui/Icon';
import { Bell, ChevronLeft, Plus, WifiOff } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { SearchInput } from '@/components/ui/SearchInput';
import { ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useContentWidth } from '@/features/sms/look';
import { openNoticeFile } from '@/features/student/components';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { Notice } from '@/lib/api';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { useApi } from '@/session/ApiProvider';
import { useStepBack } from '@/hooks/useStepBack';
import {
  chipsFor,
  clockTime,
  filterNotices,
  isScheduled,
  timeLabel,
  unreadIds,
  type NoticeChip,
} from './model';
import { NoticeComposer, type PublishResult } from './NoticeComposer';
import {
  FilterChip,
  NoticeActionBar,
  NoticeArticle,
  NoticeGroups,
  NoticeToolbar,
} from './NoticeParts';
import { TextedDialog, TextGuardiansDialog } from './NoticeTexts';
import { useReadNotices } from './read-state';

export type NoticesRole = 'admin' | 'teacher' | 'student';

const isOffline = (e: unknown) =>
  !!e && typeof e === 'object' && 'kind' in e && (e as { kind: unknown }).kind === 'network';

export function NoticesScreen({
  role,
  query,
}: {
  role: NoticesRole;
  query: UseQueryResult<Notice[]>;
}) {
  const admin = role === 'admin';
  const phone = useBreakpoint() === 'mobile';
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: cw, onLayout } = useContentWidth();
  // Mockup: the list and the reader side by side once the space beside the nav is 900px.
  const split = !phone && cw >= 900;
  const paneW = cw >= 1100 ? 380 : 340;
  const toast = useToast();
  const { notices } = useApi();
  const params = useLocalSearchParams<{ id?: string }>();
  const [search, setSearch] = usePageState('search', '');
  const [chip, setChip] = usePageState<NoticeChip>('chip', 'all');
  const memory = useScrollMemory('list', `${chip} ${search}`);
  const [selectedId, setSelectedId] = useState<number | null>(() =>
    params.id && Number(params.id) > 0 ? Number(params.id) : null,
  );
  const [composer, setComposer] = useState<{ editing: Notice | null } | null>(null);
  const [texting, setTexting] = useState<Notice | null>(null);
  const [texted, setTexted] = useState<Notice | null>(null);
  const [failedTexts, setFailedTexts] = useState<ReadonlySet<number>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<Notice | null>(null);
  const { read, loaded, markRead } = useReadNotices(role);
  // Opened from elsewhere (student home) while this tab was already mounted.
  useEffect(() => {
    const id = Number(params.id);
    if (id > 0) setSelectedId(id);
  }, [params.id]);

  const list = useMemo(() => query.data ?? [], [query.data]);
  const unread = useMemo(
    () => (admin || !loaded ? new Set<number>() : unreadIds(list, read)),
    [admin, loaded, list, read],
  );
  const shown = useMemo(
    () => filterNotices(list, search, chip, { unread }),
    [list, search, chip, unread],
  );
  const selected = list.find((n) => n.id === selectedId) ?? null;

  // Wide screens always show a notice in the reading pane.
  useEffect(() => {
    if (split && !selected && shown[0]) setSelectedId(shown[0].id);
  }, [split, selected, shown]);
  useEffect(() => {
    if (!admin && selected) markRead([selected.id]);
  }, [admin, selected, markRead]);

  const remove = useAdminMutation({
    mutationFn: (id: number) => notices.remove(id),
    invalidate: [['notices'], ['dashboard']],
    success: 'Notice deleted',
    failure: "Couldn't delete the notice",
    onSuccess: (_r, id) => {
      setDeleteTarget(null);
      if (id === selectedId) setSelectedId(null);
    },
  });

  const openPdf = (n: Notice) =>
    void openNoticeFile(n).then(
      (ok) => ok || toast.error('This PDF is not available.'),
      () => toast.error("Couldn't open the PDF."),
    );
  const textsDone = (id: number, ok: boolean) =>
    setFailedTexts((s) => {
      const next = new Set(s);
      if (ok) next.delete(id);
      else next.add(id);
      return next;
    });
  const saved = (r: PublishResult) => {
    setComposer(null);
    setSelectedId(r.notice.id);
    if (r.texts === 'failed') textsDone(r.notice.id, false);
    else if (r.texts) textsDone(r.notice.id, true);
  };

  const canText = (n: Notice) => !isScheduled(n);
  const newNotice = () => setComposer({ editing: null });
  // Keeps the notice on screen while the phone reader slides away.
  const lastSelected = useRef<Notice | null>(null);
  if (selected) lastSelected.current = selected;
  const reading = selected ?? lastSelected.current;

  const offline = query.isError && isOffline(query.error);
  const scheduledCount = useMemo(() => list.filter((n) => isScheduled(n)).length, [list]);
  const chipCount = (c: NoticeChip) =>
    c === 'unread' ? unread.size : c === 'scheduled' ? scheduledCount : 0;

  const empty = !query.isPending && !(query.isError && !query.data) && list.length === 0;

  const chips = chipsFor(admin).map((c) => (
    <FilterChip
      key={c.id}
      compact={!phone}
      testID={`notice-chip-${c.id}`}
      label={c.label}
      count={chipCount(c.id)}
      on={chip === c.id}
      onPress={() => setChip(c.id)}
    />
  ));

  const tools = (
    <View className="gap-3">
      <SearchInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search notices"
        label="Search notices"
        testID="notice-search"
      />
      {phone ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2"
          accessibilityRole="radiogroup"
        >
          {chips}
        </ScrollView>
      ) : (
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
          {chips}
        </View>
      )}
    </View>
  );

  const savedAt = timeLabel(
    clockTime({ created_at: new Date(query.dataUpdatedAt || Date.now()).toISOString() }),
  );
  const offlineBanner = query.isError ? (
    <View
      testID="notice-offline"
      className="flex-row items-center gap-2.5 rounded-[12px] border border-amber-200 bg-amber-50 px-3 py-2.5"
    >
      <Icon icon={WifiOff} size={16} rawColor="#973c00" />
      <Text className="flex-1 text-[13px] leading-[18px] text-amber-800">
        {`${offline ? "You're offline" : "Couldn't refresh"}. Showing notices from ${savedAt}. Opening a PDF needs a connection.`}
      </Text>
      <Button
        size="sm"
        variant="outline"
        label="Retry"
        onPress={() => void query.refetch()}
        className="border-amber-200"
      />
    </View>
  ) : null;

  const emptyState = (
    <View className="items-center gap-3 px-6 py-14" testID="notice-empty">
      <View
        className={cn(
          'bg-muted items-center justify-center rounded-full',
          phone ? 'h-16 w-16' : 'h-[72px] w-[72px]',
        )}
      >
        <Icon icon={Bell} size={phone ? 28 : 32} color="mutedForeground" />
      </View>
      <Text
        weight="semibold"
        className={phone ? 'text-xl leading-[26px]' : 'text-[22px] leading-7'}
      >
        No notices yet
      </Text>
      <Text
        color="mutedForeground"
        className="max-w-[360px] text-center text-[15px] leading-[21px]"
      >
        {admin
          ? 'Notices you post show on your school website and in the app.'
          : 'When your school posts a notice, it shows up here.'}
      </Text>
      {admin ? (
        <Button
          size={phone ? 'lg' : 'default'}
          icon={Plus}
          label="Write the first notice"
          onPress={newNotice}
          className={cn('mt-2', !phone && 'h-11')}
          testID="notice-first"
        />
      ) : null}
    </View>
  );

  const noMatch = (
    <View className="items-center px-6 py-10">
      <Text color="mutedForeground" className="text-center text-[15px]">
        {search.trim()
          ? 'No notices match that.'
          : chip === 'unread'
            ? 'You have read every notice.'
            : chip === 'scheduled'
              ? 'Nothing scheduled.'
              : 'No notices this month.'}
      </Text>
    </View>
  );

  const loadingRows = (
    <View
      testID="notice-loading"
      className={cn(phone && 'border-border overflow-hidden rounded-[14px] border')}
    >
      {[0, 1, 2, 3, 4].map((i) => (
        <View
          key={i}
          className={cn(
            'flex-row gap-3 py-3',
            phone ? 'pl-3.5 pr-3' : 'px-2',
            phone && i > 0 && 'border-border border-t',
          )}
        >
          <Skeleton width={44} height={44} className="rounded-[8px]" />
          <View className="flex-1 gap-2 pt-1">
            <Skeleton height={14} className="w-4/5 rounded" />
            <Skeleton height={12} className="w-1/2 rounded" />
          </View>
        </View>
      ))}
    </View>
  );

  const listContent = query.isPending ? (
    loadingRows
  ) : query.isError && !query.data ? (
    <ErrorState
      title={offline ? "You're offline" : "Couldn't load notices"}
      message={offline ? 'Connect to the internet to see notices.' : query.error.message}
      onRetry={() => void query.refetch()}
    />
  ) : empty ? (
    emptyState
  ) : shown.length === 0 ? (
    noMatch
  ) : (
    <NoticeGroups
      pane={!phone}
      list={shown}
      admin={admin}
      unread={unread}
      failedTexts={failedTexts}
      selectedId={split ? selectedId : null}
      onOpen={(n) => setSelectedId(n.id)}
    />
  );

  const refresh = (
    <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
  );

  const article = (n: Notice, wide: boolean) => (
    <NoticeArticle
      notice={n}
      admin={admin}
      wide={wide}
      textsFailed={failedTexts.has(n.id)}
      onRetryTexts={() => setTexting(n)}
      onOpenLogs={() => router.push('/sms')}
      onOpenPdf={() => openPdf(n)}
      onViewTexted={() => setTexted(n)}
    />
  );

  const dialogs = admin ? (
    <>
      <NoticeComposer
        open={composer !== null}
        editing={composer?.editing ?? null}
        onClose={() => setComposer(null)}
        onSaved={saved}
      />
      <TextGuardiansDialog notice={texting} onClose={() => setTexting(null)} onDone={textsDone} />
      <TextedDialog notice={texted} onClose={() => setTexted(null)} />
      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        busy={remove.isPending}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
        confirmLabel="Delete notice"
        message={`Delete "${deleteTarget?.title ?? 'this notice'}"? It disappears for everyone${
          deleteTarget && (deleteTarget.file ?? deleteTarget.download_url)
            ? ' and the PDF is removed'
            : ''
        }. Texts already sent stay sent.`}
      />
    </>
  ) : null;

  // ---- phone ------------------------------------------------------------------------------

  // On a phone the notice is a full-screen modal with its own back.
  useStepBack(!phone && !split && selected ? () => setSelectedId(null) : undefined);

  if (phone) {
    const detailOpen = selected !== null;
    return (
      <View className="flex-1" testID="notices-phone">
        <ScrollView
          {...memory}
          className="flex-1"
          contentContainerClassName={cn('gap-3 px-4 pt-3', admin ? 'pb-24' : 'pb-6')}
          refreshControl={refresh}
        >
          {query.isPending ? (
            <View className="gap-3">
              <Skeleton height={44} className="rounded-[12px]" />
              <View className="flex-row gap-2">
                {[64, 96, 88].map((w) => (
                  <Skeleton key={w} width={w} height={36} className="rounded-full" />
                ))}
              </View>
            </View>
          ) : empty || (query.isError && !query.data) ? null : (
            tools
          )}
          {offlineBanner}
          {listContent}
        </ScrollView>
        {admin && !empty && !query.isPending ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New notice"
            testID="new-notice"
            onPress={newNotice}
            className="bg-primary absolute bottom-4 right-4 h-[52px] flex-row items-center gap-2 rounded-[16px] px-5 active:opacity-80"
            style={{ boxShadow: '0 8px 20px -6px rgba(15, 23, 42, 0.45)' }}
          >
            <Icon icon={Plus} size={20} color="primaryForeground" />
            <Text weight="semibold" color="primaryForeground" className="text-[15px]">
              New notice
            </Text>
          </Pressable>
        ) : null}
        <AnimatedModal
          visible={detailOpen}
          onRequestClose={() => setSelectedId(null)}
          variant="sheet"
          fullScreen
          scrimOpacity={0}
        >
          <View className="bg-background flex-1" style={{ paddingTop: insets.top }}>
            <View className="border-border h-14 flex-row items-center gap-1 border-b px-1.5">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to notices"
                testID="notice-back"
                onPress={() => setSelectedId(null)}
                className="active:bg-muted h-11 w-11 items-center justify-center rounded-full"
              >
                <Icon icon={ChevronLeft} size={24} />
              </Pressable>
              <Text
                weight="semibold"
                accessibilityRole="header"
                className="text-[17px] leading-[22px]"
              >
                Notice
              </Text>
            </View>
            <ScrollView className="flex-1" contentContainerClassName="px-4 pb-6 pt-4">
              {reading ? article(reading, false) : null}
            </ScrollView>
            {admin && reading ? (
              <View style={{ paddingBottom: insets.bottom }} className="bg-card">
                <NoticeActionBar
                  canText={canText(reading)}
                  onEdit={() => setComposer({ editing: reading })}
                  onText={() => setTexting(reading)}
                  onDelete={() => setDeleteTarget(reading)}
                />
              </View>
            ) : (
              <View style={{ height: insets.bottom }} />
            )}
            {detailOpen ? dialogs : null}
          </View>
        </AnimatedModal>
        {detailOpen ? null : dialogs}
      </View>
    );
  }

  // ---- tablet and laptop ------------------------------------------------------------------

  const inPlace = !split && selected !== null;
  const slot = (
    <NavbarSlot
      back={inPlace ? { label: 'Back to notices', onPress: () => setSelectedId(null) } : undefined}
      action={
        admin && !inPlace && !empty
          ? { label: 'New notice', icon: Plus, onPress: newNotice, testID: 'new-notice' }
          : undefined
      }
    />
  );

  const listPane = (
    <View className="flex-1">
      {empty || (query.isError && !query.data) ? null : (
        <View className="border-border gap-3 border-b px-4 pb-3 pt-4">
          {query.isPending ? <Skeleton height={42} className="rounded-[8px]" /> : tools}
          {offlineBanner}
        </View>
      )}
      <ScrollView
        {...memory}
        className="flex-1"
        contentContainerClassName="px-2 pb-4 pt-1"
        refreshControl={refresh}
      >
        {listContent}
      </ScrollView>
    </View>
  );

  const reader = (n: Notice) => (
    <View className="bg-muted/50 flex-1" testID="notice-reading-pane">
      {admin ? (
        <NoticeToolbar
          notice={n}
          canText={canText(n)}
          onEdit={() => setComposer({ editing: n })}
          onText={() => setTexting(n)}
          onDelete={() => setDeleteTarget(n)}
        />
      ) : null}
      <ScrollView className="flex-1" contentContainerClassName="items-center px-8 pb-10 pt-7">
        <View className="w-full max-w-[720px]">{article(n, true)}</View>
      </ScrollView>
    </View>
  );

  return (
    <View className="flex-1" onLayout={onLayout} testID={split ? 'notices-split' : 'notices-wide'}>
      {slot}
      <PageWidth className={cn('flex-1', cw > PAGE_MAX_WIDTH && 'border-border border-x')}>
        {split ? (
          empty ? (
            <View className="flex-1 justify-center">{emptyState}</View>
          ) : (
            <View className="flex-1 flex-row">
              <View className="border-border border-r" style={{ width: paneW }}>
                {listPane}
              </View>
              {selected ? (
                reader(selected)
              ) : (
                <View className="bg-muted/50 flex-1 items-center justify-center">
                  {query.isPending ? (
                    <View className="w-full max-w-[720px] gap-4 px-8">
                      <Skeleton height={14} className="w-40 rounded" />
                      <Skeleton height={32} className="w-3/4 rounded" />
                      <Skeleton height={120} className="rounded-[12px]" />
                    </View>
                  ) : (
                    <Text color="mutedForeground" className="text-[15px]">
                      Pick a notice to read it.
                    </Text>
                  )}
                </View>
              )}
            </View>
          )
        ) : selected ? (
          reader(selected)
        ) : empty ? (
          <View className="flex-1 justify-center">{emptyState}</View>
        ) : (
          listPane
        )}
      </PageWidth>
      {dialogs}
    </View>
  );
}
