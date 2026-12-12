/**
 * Small counts on bottom tabs (e.g. unread notices). A page or layout sets the count; the tab bar
 * reads it. Module state, so it survives tab switches; cleared when set to 0.
 */
import { useSyncExternalStore } from 'react';

const counts = new Map<string, number>();
const listeners = new Set<() => void>();

export function setTabBadge(id: string, count: number) {
  const next = Math.max(0, Math.floor(count));
  if ((counts.get(id) ?? 0) === next) return;
  if (next) counts.set(id, next);
  else counts.delete(id);
  for (const l of listeners) l();
}

export const tabBadge = (id: string) => counts.get(id) ?? 0;

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useTabBadge(id: string): number {
  return useSyncExternalStore(
    subscribe,
    () => tabBadge(id),
    () => tabBadge(id),
  );
}

/** "9+" past nine, like the web navbar's bell. */
export const badgeLabel = (n: number) => (n > 9 ? '9+' : String(n));
