/**
 * In-app notifications for admins and teachers: a bell in the navbar with the unread count, and a
 * list of recent requests. Live over the shared socket (topic "notifications"); the REST list is
 * the first load and the catch-up after a drop. A bundle that finishes is announced once with a
 * toast, and a ready one opens its PDF from the list.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Bell } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import {
  formatBundleScope,
  NOTIFICATIONS_TOPIC,
  parseNotifications,
  SESSION_YEAR_NOTIFICATION,
  type AppNotification,
  type NotificationsSnapshot,
} from '@/lib/api';
import { openRemote } from '@/lib/files/open-pdf';
import { pdfFileName } from '@/lib/files/pdf-name';
import { useApi, useSession } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { cn } from '@/lib/utils';
import { onNotificationListRequest } from './open-request';

const NOTIFY_ROLES = ['admin', 'teacher'];

/** Bell for the navbar. Renders nothing for other roles (the API refuses them too). */
export function NotificationBell() {
  const role = useSession().user?.role;
  if (!role || !NOTIFY_ROLES.includes(role)) return null;
  return <NotificationBellButton />;
}

const isSessionYear = (n: AppNotification) => n.type === SESSION_YEAR_NOTIFICATION;
/** What the marksheets are of: "All session", "Class Nine (all sections)". */
const scopeOf = (n: AppNotification) =>
  isSessionYear(n) ? 'All session' : formatBundleScope({ class: n.cls, section: n.section });

/**
 * Fetch the PDF fresh from its target (exam, class, section; or the whole year). Nothing is stored: R2 links
 * are per content hash and go stale when the bundle is regenerated.
 */
export function useBundleDownload() {
  const { marks, promotions } = useApi();
  const toast = useToast();
  return async (n: AppNotification, onDone?: () => void) => {
    try {
      const r = isSessionYear(n)
        ? await promotions.allSessionPdf(n.year)
        : await marks.bundle({
            cls: n.cls,
            year: n.year,
            exam: n.examName,
            section: n.section === 'ALL' ? undefined : n.section,
          });
      if ('queued' in r) {
        toast.success("Still preparing. We'll notify you when it's ready.");
        return;
      }
      await openRemote(
        async () => r.url,
        pdfFileName(
          isSessionYear(n)
            ? ['session-marksheets', n.year]
            : [`class-${n.cls}`, 'marksheets', n.examName, n.year],
        ),
      );
      onDone?.();
    } catch {
      toast.error('Failed to download marksheet');
    }
  };
}

/**
 * One instance per bell (owned by NotificationBellButton). Its live subscription must stay stable:
 * the query key is memoised, because an unstable key re-subscribes on every render and the hub
 * closes the socket whenever the last topic leaves.
 */
function useNotificationsFeed() {
  const { notifications, live } = useApi();
  const { resolution } = useTenant();
  const qc = useQueryClient();
  const toast = useToast();
  const download = useBundleDownload();
  const tenantKey = resolution.tenantKey;
  const key = useMemo(() => privateQueryKey(tenantKey, 'notifications'), [tenantKey]);

  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => notifications.list(signal),
  });

  // Live pushes replace the list; a reconnect refetches what was missed while the link was down.
  useEffect(() => {
    let wasDown = false;
    const off = live.subscribe(NOTIFICATIONS_TOPIC, {
      onMessage: (event, data) => {
        if (event !== 'notifications') return;
        qc.setQueryData<NotificationsSnapshot>(key, parseNotifications(data));
      },
      onConnection: (up) => {
        if (!up) wasDown = true;
        else if (wasDown) {
          wasDown = false;
          void qc.invalidateQueries({ queryKey: key });
        }
      },
    });
    return off;
  }, [live, qc, key]);

  // Announce each request once when it settles. The first snapshot only records what is already
  // settled, so opening the app does not replay old results. A request made in this session is
  // new to the list, so its result is announced when it arrives.
  const seeded = useRef(false);
  const announced = useRef(new Set<number>());
  useEffect(() => {
    const data = query.data;
    if (!data) return;
    for (const n of data.items) {
      if (n.status === 'pending' || announced.current.has(n.id)) continue;
      announced.current.add(n.id);
      if (!seeded.current) continue;
      const scope = scopeOf(n);
      if (n.status === 'ready') {
        toast.success(`${scope} marksheets are ready.`, {
          label: 'Download',
          onPress: () => void download(n),
        });
      } else toast.error(`${scope} marksheets failed${n.error ? `: ${n.error}` : '.'}`);
    }
    seeded.current = true;
  }, [query.data, toast, download]);

  return { query, key, notifications, qc };
}

function NotificationBellButton() {
  const feed = useNotificationsFeed();
  const { query, key, notifications, qc } = feed;
  const [open, setOpen] = useState(false);
  const unread = query.data?.unread ?? 0;

  const onOpen = () => {
    setOpen(true);
    if (unread === 0) return;
    // The list is seen: clear the badge now, the server catches up.
    qc.setQueryData<NotificationsSnapshot>(key, (prev) =>
      prev
        ? {
            unread: 0,
            items: prev.items.map((i) => ({ ...i, readAt: i.readAt ?? new Date().toISOString() })),
          }
        : prev,
    );
    void notifications.markAllRead().catch(() => undefined);
  };

  // A tapped "marksheets are ready" notification opens the list too.
  const openNow = useRef(onOpen);
  useEffect(() => {
    openNow.current = onOpen;
  });
  useEffect(() => onNotificationListRequest(() => openNow.current()), []);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        testID="notification-bell"
        onPress={onOpen}
        className="active:bg-sidebar-accent h-11 w-11 items-center justify-center rounded-lg"
      >
        <Icon icon={Bell} size={20} />
        {unread > 0 ? (
          <View className="bg-destructive absolute right-0.5 top-0.5 min-w-[18px] items-center rounded-full px-1">
            <Text size="xs" weight="bold" className="text-white">
              {unread > 9 ? '9+' : String(unread)}
            </Text>
          </View>
        ) : null}
      </Pressable>
      <NotificationsDialog
        open={open}
        onClose={() => setOpen(false)}
        items={query.data?.items ?? []}
      />
    </>
  );
}

function NotificationsDialog({
  open,
  onClose,
  items,
}: {
  open: boolean;
  onClose: () => void;
  items: AppNotification[];
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Notifications"
      size="md"
      testID="notifications-dialog"
    >
      <View className="gap-2">
        {items.length === 0 ? (
          <Text color="mutedForeground">
            Nothing yet. Marksheet downloads you request show up here.
          </Text>
        ) : null}
        {items.map((n) => (
          <NotificationRow key={n.id} n={n} onDone={onClose} />
        ))}
      </View>
    </Dialog>
  );
}

function NotificationRow({ n, onDone }: { n: AppNotification; onDone: () => void }) {
  const download = useBundleDownload();
  const ready = n.status === 'ready';
  const scope = scopeOf(n);
  const title =
    n.status === 'pending'
      ? `Preparing ${scope} marksheets…`
      : ready
        ? `${scope} marksheets are ready`
        : `${scope} marksheets failed`;

  const onPress = () => void download(n, onDone);

  return (
    <Pressable
      accessibilityRole={ready ? 'button' : 'text'}
      accessibilityLabel={title}
      disabled={!ready}
      onPress={onPress}
      testID={`notification-${n.id}`}
      className={cn('border-border gap-0.5 rounded-lg border p-3', ready && 'active:bg-accent')}
    >
      <Text weight={n.readAt ? 'regular' : 'semibold'}>{title}</Text>
      <Text size="xs" color="mutedForeground">
        {n.examName} {n.year}
        {ready ? ' · tap to download' : ''}
        {n.status === 'failed' && n.error ? ` · ${n.error}` : ''}
      </Text>
    </Pressable>
  );
}
