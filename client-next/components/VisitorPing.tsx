'use client';

import axios from 'axios';
import { useEffect } from 'react';

const KEY = 'visitor-tab';
const DEFAULT_MS = 60_000;

/** Random id of this tab: kept across reloads, gone when the tab closes. */
function tabId(): string {
  const make = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved) return saved;
    const id = make();
    sessionStorage.setItem(KEY, id);
    return id;
  } catch {
    return make(); // storage blocked
  }
}

/** Counts open tabs for Grafana ("visitors online now"). Only while the tab is visible. */
export function VisitorPing() {
  useEffect(() => {
    const id = tabId();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let nextAt = 0;
    let stopped = false;

    const run = async () => {
      clearTimeout(timer);
      if (stopped || document.hidden) return;
      const wait = nextAt - Date.now();
      if (wait > 0) {
        timer = setTimeout(run, wait);
        return;
      }
      nextAt = Date.now() + DEFAULT_MS;
      try {
        const { data } = await axios.post<{ data: { next_ms: number } }>('/api/visitor-pings', {
          id,
        });
        nextAt = Date.now() + Math.max(DEFAULT_MS, data.data.next_ms || 0);
      } catch {
        // Only a count: try again at the next turn.
      }
      void run();
    };

    void run();
    document.addEventListener('visibilitychange', run);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }, []);
  return null;
}
