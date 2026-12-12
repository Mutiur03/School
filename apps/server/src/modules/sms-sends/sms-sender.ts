import type { AuthUser } from '../../common/current-user.decorator.js';
import type { SmsSender } from './sms-sends.service.js';

/** The fields sms_sends keeps about who started a send (admins have a username, teachers a name). */
export const smsSenderOf = (user?: AuthUser | null): SmsSender => {
  if (!user) return { role: 'system', id: null, name: null };
  const u = user as unknown as { id?: number; role?: string; name?: string; username?: string };
  const name = (u.name ?? u.username ?? '').toString().slice(0, 150) || null;
  return { role: u.role ?? null, id: typeof u.id === 'number' ? u.id : null, name };
};

export const senderColumns = (s?: SmsSender) => ({
  sent_by_role: s?.role ?? 'system',
  sent_by_id: s?.id ?? null,
  sent_by_name: s?.name ?? null,
});
