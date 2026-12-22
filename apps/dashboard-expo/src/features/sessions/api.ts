/**
 * Login sessions contract: GET /api/auth/sessions, DELETE /api/auth/sessions/:id,
 * DELETE /api/auth/sessions/others. Local type until it moves to @school/shared-schemas
 * (then replace `LoginSession` with the shared type; nothing else changes).
 */
import type { ApiClient } from '@/lib/api';

export interface LoginSession {
  id: string;
  device: { browser?: string; os?: string; type?: string; name?: string } | null;
  ip: string | null;
  location: string | null;
  created_at: string;
  last_used_at: string;
  client: 'web' | 'native';
  current: boolean;
}

const PATH = '/api/auth/sessions';

export const sessionsApi = (client: ApiClient) => ({
  list: (signal?: AbortSignal) => client.get<LoginSession[]>(PATH, { signal }),
  revoke: (id: string) => client.delete<unknown>(`${PATH}/${encodeURIComponent(id)}`),
  revokeOthers: () => client.delete<unknown>(`${PATH}/others`),
});

export function deviceLabel(s: LoginSession): string {
  const d = s.device;
  if (d?.name) return d.name;
  const parts = [d?.browser, d?.os].filter(Boolean);
  if (d?.browser && d.os) return `${d.browser} on ${d.os}`;
  return parts[0] ?? (s.client === 'native' ? 'Mobile app' : 'Unknown device');
}

const KIND_WORD: Record<DeviceKind, string> = {
  phone: 'phone',
  tablet: 'tablet',
  desktop: 'computer',
  unknown: 'device',
};

/** "They’ll need your password to sign in again. This phone stays signed in." */
export function signOutText(count: number, current: LoginSession | undefined): string {
  const here = KIND_WORD[current ? deviceKind(current) : 'unknown'];
  return `${count === 1 ? 'It’ll' : 'They’ll'} need your password to sign in again. This ${here} stays signed in.`;
}

export const placeLine = (s: LoginSession) =>
  [s.client === 'native' ? 'Mobile app' : 'Web browser', s.location || s.ip]
    .filter(Boolean)
    .join(' · ');

export type DeviceKind = 'phone' | 'tablet' | 'desktop' | 'unknown';

/** Same buckets as Connecta's device icon. The native app is always a phone or tablet. */
export function deviceKind(s: LoginSession): DeviceKind {
  const type = s.device?.type;
  if (type === 'tablet') return 'tablet';
  if (type === 'mobile' || type === 'wearable' || s.client === 'native') return 'phone';
  if (s.device?.os || s.device?.browser) return 'desktop';
  return 'unknown';
}

export function relativeTime(iso: string, now = Date.now()): string {
  const secs = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (Number.isNaN(secs) || secs < 60) return 'just now';
  const units: [number, string][] = [
    [86400, 'day'],
    [3600, 'hour'],
    [60, 'minute'],
  ];
  const [size, name] = units.find(([n]) => secs >= n) ?? [60, 'minute'];
  const n = Math.floor(secs / size);
  return `${n} ${name}${n === 1 ? '' : 's'} ago`;
}
