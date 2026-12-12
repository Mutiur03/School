/**
 * Which notices this reader has opened on this device (per school, per role). Kept in tenant
 * storage as a JSON id list; shared through a small store so the list, the reading view and the
 * tab badge agree without a refetch.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useTenantStorage } from '@/tenant/useTenantStorage';
import { addReadIds, parseReadIds } from './read-ids';

type Entry = { ids: Set<number>; loaded: boolean; listeners: Set<() => void> };
const stores = new Map<string, Entry>();
const EMPTY: ReadonlySet<number> = new Set();

function entry(key: string): Entry {
  let e = stores.get(key);
  if (!e) {
    e = { ids: new Set(), loaded: false, listeners: new Set() };
    stores.set(key, e);
  }
  return e;
}

export function useReadNotices(role: string) {
  const storage = useTenantStorage();
  const name = `notices-read-${role}`;
  const key = `${storage.tenantKey}:${name}`;
  const e = entry(key);

  useEffect(() => {
    if (e.loaded) return;
    let live = true;
    void storage.get(name).then((raw) => {
      if (!live) return;
      e.ids = new Set(addReadIds(parseReadIds(raw), [...e.ids]));
      e.loaded = true;
      for (const l of e.listeners) l();
    });
    return () => {
      live = false;
    };
  }, [e, name, storage]);

  const subscribe = useCallback(
    (l: () => void) => {
      e.listeners.add(l);
      return () => {
        e.listeners.delete(l);
      };
    },
    [e],
  );
  const read = useSyncExternalStore(
    subscribe,
    () => e.ids,
    () => EMPTY,
  );

  const markRead = useCallback(
    (ids: readonly number[]) => {
      const fresh = ids.filter((id) => !e.ids.has(id));
      if (!fresh.length) return;
      const next = addReadIds(e.ids, fresh);
      e.ids = new Set(next);
      for (const l of e.listeners) l();
      void storage.set(name, JSON.stringify(next)).catch(() => undefined);
    },
    [e, name, storage],
  );

  return { read, loaded: e.loaded, markRead };
}
