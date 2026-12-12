/**
 * Notices for admins, teachers and students.
 *
 * Phone and tablet portrait: the list (search, chips, month groups); tapping a notice opens the
 * reading view with a back button. Tablet landscape and laptop (≥1024): a 380px list beside the
 * reading pane. Admins also write (New notice), edit, text guardians and delete; on phones those
 * sit in a bar under the reading view and a floating New notice button. Readers get unread dots
 * (published in the last 30 days and not opened on this device) and an Unread chip.
 */
import type { UseQueryResult } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Icon } from '@/components/ui/Icon';
import { Bell, MessageSquareText, Pencil, Plus, Trash2, WifiOff } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { SearchInput } from '@/components/ui/SearchInput';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { openNoticeFile } from '@/features/student/components';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import type { Notice } from '@/lib/api';
import { useApi } from '@/session/ApiProvider';
import { cn } from '@/lib/utils';
import {
  chipsFor,
  filterNotices,
  isScheduled,
  noticeSummary,
  unreadIds,
  type NoticeChip,
} from './model';
import { NoticeComposer, type PublishResult } from './NoticeComposer';
import { NoticeGroups, NoticeReader, ToggleChip } from './NoticeParts';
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
  const split = useMinWidth('lg');
  const phone = useBreakpoint() === 'mobile';
  const toast = useToast();
  const { notices } = useApi();
  const params = useLocalSearchParams<{ id?: string }>();
  const [search, setSearch] = useState('');
  const [chip, setChip] = useState<NoticeChip>('all');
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
  const wideActions = (n: Notice) => (
    <>
      <Button
        size="sm"
        variant="outline"
        icon={Pencil}
        label="Edit"
        onPress={() => setComposer({ editing: n })}
        testID="notice-edit"
      />
      {canText(n) ? (
        <Button
          size="sm"
          variant="outline"
          icon={MessageSquareText}
          label="Text guardians"
          onPress={() => setTexting(n)}
          testID="notice-text"
        />
      ) : null}
      <Button
        size="sm"
        variant="outline"
        icon={Trash2}
        label="Delete"
        onPress={() => setDeleteTarget(n)}
        testID="notice-delete"
      />
    </>
  );

  const offline = query.isError && isOffline(query.error);
  const listBody = query.isPending ? (
    <View className="gap-3" testID="notice-loading">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} height={64} className="rounded-lg" />
      ))}
    </View>
  ) : query.isError && !query.data ? (
    <ErrorState
      title={offline ? "You're offline" : "Couldn't load notices"}
      message={offline ? 'Connect to the internet to see notices.' : query.error.message}
      onRetry={() => void query.refetch()}
    />
  ) : list.length === 0 ? (
    <EmptyState
      icon={Bell}
      title="No notices yet"
      message={
        admin
          ? 'Notices you publish show up here and in the app.'
          : 'New notices from your school show up here.'
      }
      action={
        admin ? (
          <Button label="New notice" icon={Plus} onPress={() => setComposer({ editing: null })} />
        ) : undefined
      }
    />
  ) : (
    <>
      {query.isError ? (
        <View className="flex-row items-center gap-2 rounded-lg bg-amber-50 px-3 py-2">
          <Icon icon={WifiOff} size={14} color="mutedForeground" />
          <Text size="xs" className="flex-1 text-amber-900">
            Showing saved notices. Pull to refresh when you are back online.
          </Text>
        </View>
      ) : null}
      {shown.length === 0 ? (
        <EmptyState
          message={
            search.trim()
              ? `No notices match “${search.trim()}”.`
              : chip === 'unread'
                ? "You're all caught up."
                : chip === 'scheduled'
                  ? 'Nothing scheduled.'
                  : 'No notices this month.'
          }
        />
      ) : (
        <NoticeGroups
          list={shown}
          admin={admin}
          unread={unread}
          selectedId={split ? selectedId : null}
          onOpen={(n) => setSelectedId(n.id)}
        />
      )}
    </>
  );

  const tools = (
    <View className="gap-3">
      <SearchInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search notices…"
        label="Search notices"
        testID="notice-search"
      />
      <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
        {chipsFor(admin).map((c) => (
          <ToggleChip
            key={c.id}
            testID={`notice-chip-${c.id}`}
            label={c.id === 'unread' && unread.size ? `${c.label} · ${unread.size}` : c.label}
            on={chip === c.id}
            onPress={() => setChip(c.id)}
          />
        ))}
      </View>
    </View>
  );

  const description = query.isPending
    ? 'Loading…'
    : admin
      ? noticeSummary(list)
      : unread.size
        ? `${unread.size} new`
        : 'All read';

  const dialogs = (
    <>
      {admin ? (
        <>
          <NoticeComposer
            open={composer !== null}
            editing={composer?.editing ?? null}
            onClose={() => setComposer(null)}
            onSaved={saved}
          />
          <TextGuardiansDialog
            notice={texting}
            onClose={() => setTexting(null)}
            onDone={textsDone}
          />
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
      ) : null}
    </>
  );

  const newButton = admin ? (
    <Button
      label="New notice"
      icon={Plus}
      onPress={() => setComposer({ editing: null })}
      testID="new-notice"
    />
  ) : undefined;

  if (split) {
    return (
      <View className="flex-1 flex-row" testID="notices-split">
        <View className="border-border w-[380px] border-r">
          <ScrollView contentContainerClassName="gap-4 p-5">
            <View className="flex-row items-start justify-between gap-3">
              <View className="shrink">
                <Text size="2xl" weight="bold" color="heading" accessibilityRole="header">
                  Notices
                </Text>
                <Text size="sm" color="mutedForeground" tabular>
                  {description}
                </Text>
              </View>
              {newButton}
            </View>
            {tools}
            {listBody}
          </ScrollView>
        </View>
        <ScrollView className="flex-1" contentContainerClassName="p-8">
          <View className="w-full max-w-2xl">
            {selected ? (
              <NoticeReader
                notice={selected}
                admin={admin}
                onOpenPdf={() => openPdf(selected)}
                actions={admin ? wideActions(selected) : undefined}
                textsFailed={failedTexts.has(selected.id)}
                onRetryTexts={() => setTexting(selected)}
                onViewTexted={() => setTexted(selected)}
              />
            ) : list.length ? (
              <EmptyState message="Pick a notice to read it." />
            ) : null}
          </View>
        </ScrollView>
        {dialogs}
      </View>
    );
  }

  if (selected) {
    return (
      <View className="flex-1">
        <ScrollView
          className="flex-1"
          contentContainerClassName="grow p-4 sm:p-6"
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching}
              onRefresh={() => void query.refetch()}
            />
          }
        >
          <View className="w-full max-w-2xl self-center">
            <NoticeReader
              notice={selected}
              admin={admin}
              onBack={() => setSelectedId(null)}
              onOpenPdf={() => openPdf(selected)}
              actions={admin && !phone ? wideActions(selected) : undefined}
              textsFailed={failedTexts.has(selected.id)}
              onRetryTexts={() => setTexting(selected)}
              onViewTexted={() => setTexted(selected)}
            />
          </View>
        </ScrollView>
        {admin && phone ? (
          <View
            className="border-border bg-background flex-row gap-2 border-t px-4 py-3"
            testID="notice-action-bar"
          >
            <BarButton
              icon={Pencil}
              label="Edit"
              onPress={() => setComposer({ editing: selected })}
            />
            {canText(selected) ? (
              <BarButton
                icon={MessageSquareText}
                label="Text guardians"
                onPress={() => setTexting(selected)}
              />
            ) : null}
            <BarButton
              icon={Trash2}
              label="Delete"
              danger
              onPress={() => setDeleteTarget(selected)}
            />
          </View>
        ) : null}
        {dialogs}
      </View>
    );
  }

  return (
    <View className="flex-1">
      <PageLayout
        title="Notices"
        description={description}
        actions={phone ? undefined : newButton}
        onRefresh={() => void query.refetch()}
        refreshing={query.isRefetching}
      >
        {tools}
        {listBody}
        {admin && phone ? <View className="h-16" /> : null}
      </PageLayout>
      {admin && phone ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New notice"
          testID="new-notice"
          onPress={() => setComposer({ editing: null })}
          className="bg-primary absolute bottom-5 right-5 h-14 flex-row items-center gap-2 rounded-full px-5 shadow-lg active:opacity-80"
        >
          <Icon icon={Plus} size={20} color="primaryForeground" />
          <Text size="sm" weight="semibold" color="primaryForeground">
            New notice
          </Text>
        </Pressable>
      ) : null}
      {dialogs}
    </View>
  );
}

function BarButton({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: typeof Pencil;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className={cn(
        'border-border min-h-12 flex-1 items-center justify-center gap-0.5 rounded-lg border active:opacity-70',
        danger && 'border-destructive/40',
      )}
    >
      <Icon icon={icon} size={18} color={danger ? 'destructive' : 'foreground'} />
      <Text size="xs" weight="medium" color={danger ? 'destructive' : 'foreground'}>
        {label}
      </Text>
    </Pressable>
  );
}
