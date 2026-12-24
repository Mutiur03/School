/**
 * In-app notifications (admin and teacher), matching server modules/notifications:
 *
 *   GET   /api/notifications   → { items: [...latest 30], unread }
 *   PATCH /api/notifications   → { updated }   (everything seen; the list was opened)
 *   live topic "notifications" → frame "notifications" with the same { items, unread } snapshot,
 *                                pushed whenever one of the user's requests settles.
 *
 * Kinds: a class/section marksheet bundle (`marksheet_bundle`) and the whole-year session PDF of
 * every student (`marksheet_session_year`, no exam or class).
 */
import type { ApiClient } from './client';
import { isObj, num, str, strOrNull } from './parse';

export const NOTIFICATIONS_PATH = '/api/notifications';
export const NOTIFICATIONS_TOPIC = 'notifications';

export const SESSION_YEAR_NOTIFICATION = 'marksheet_session_year';

export type NotificationStatus = 'pending' | 'ready' | 'failed';

export interface AppNotification {
  id: number;
  type: string;
  status: NotificationStatus;
  examId: number;
  examName: string;
  year: number;
  cls: number;
  section: string;
  error: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsSnapshot {
  items: AppNotification[];
  unread: number;
}

const STATUSES: readonly NotificationStatus[] = ['pending', 'ready', 'failed'];

function parseItem(v: Record<string, unknown>): AppNotification {
  const status = str(v.status) as NotificationStatus;
  return {
    id: num(v.id),
    type: str(v.type),
    status: STATUSES.includes(status) ? status : 'pending',
    examId: num(v.exam_id),
    examName: str(v.exam_name),
    year: num(v.year),
    cls: num(v.class),
    section: str(v.section, 'ALL'),
    error: strOrNull(v.error),
    readAt: strOrNull(v.read_at),
    createdAt: str(v.created_at),
  };
}

/** Accepts the REST body and the live frame (which also carries `topic`). */
export function parseNotifications(v: unknown): NotificationsSnapshot {
  const o = isObj(v) ? v : {};
  const items = Array.isArray(o.items) ? o.items.filter(isObj).map(parseItem) : [];
  return { items, unread: Math.max(0, num(o.unread)) };
}

export function createNotificationsApi(client: ApiClient) {
  return {
    async list(signal?: AbortSignal) {
      return parseNotifications(await client.get<unknown>(NOTIFICATIONS_PATH, { signal }));
    },
    /** Opening the list marks everything seen. */
    markAllRead() {
      return client.patch<unknown>(NOTIFICATIONS_PATH, {});
    },
  };
}

export type NotificationsApi = ReturnType<typeof createNotificationsApi>;
