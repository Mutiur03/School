import { getFileUrl } from '@/lib/cdn';
import type { NoticeItem } from '@/types';

/** The PDF when there is one, else the notice's row on the notices page (the message stays in the app). */
export const noticeHref = (n: Pick<NoticeItem, 'id' | 'file'>) =>
  getFileUrl(n.file) || `/notices#notice-${n.id}`;

/** Only a PDF opens in a new tab; a message-only notice stays on this site. */
export const noticeTarget = (n: Pick<NoticeItem, 'file'>) =>
  n.file ? { target: '_blank', rel: 'noopener noreferrer' } : {};
