/** Keeps a tab's badge at the reader's unread notice count (student Notices tab). */
import { useEffect } from 'react';
import type { Notice } from '@/lib/api';
import { setTabBadge } from '@/navigation/tab-badges';
import { unreadIds } from './model';
import { useReadNotices } from './read-state';

export function NoticeBadgeSync({
  tabId,
  role,
  list,
}: {
  tabId: string;
  role: string;
  list: readonly Notice[] | undefined;
}) {
  const { read, loaded } = useReadNotices(role);
  const count = loaded && list ? unreadIds(list, read).size : 0;
  useEffect(() => {
    setTabBadge(tabId, count);
  }, [tabId, count]);
  useEffect(() => () => setTabBadge(tabId, 0), [tabId]);
  return null;
}
