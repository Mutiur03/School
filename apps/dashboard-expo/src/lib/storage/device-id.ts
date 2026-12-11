/** Stable per-install id (32 hex chars) sent as `X-Device-Id`; kept in the device store. */
import { deviceStore } from './device-store';

const KEY = 'device-id';
let pending: Promise<string> | null = null;

const newId = (): string => {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID().replace(/-/g, '');
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
};

export function getDeviceId(): Promise<string> {
  pending ??= (async () => {
    try {
      const saved = await deviceStore.getItem(KEY);
      if (saved && /^[0-9a-f]{32}$/.test(saved)) return saved;
      const id = newId();
      await deviceStore.setItem(KEY, id);
      return id;
    } catch {
      return newId(); // storage unavailable: per-launch id
    }
  })();
  return pending;
}
