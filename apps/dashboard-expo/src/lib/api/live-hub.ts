/**
 * One WebSocket per API client, shared by every live topic on screen (e.g. `marksheet:12`).
 *
 * - subscribe(topic, handler) → the socket opens with the first topic and closes with the last.
 * - Frames are routed by `data.topic`; the server sends a snapshot on subscribe, so a handler
 *   never needs its own fetch for the starting state.
 * - Drops reconnect forever with capped backoff and resubscribe every topic on the new socket.
 * - Silence longer than IDLE_MS means the link is dead (half-open TCP never fires onclose); the
 *   server pings every ~25 s, so the socket is recycled and reconnected.
 * - 4401 (refused auth or locked school) stops retrying: callers then fall back to polling.
 */

export interface LiveSocket {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: { code: number; reason?: string }) => void) | null;
}

export interface LiveHandler {
  /** One server frame for this topic. */
  onMessage(event: string, data: unknown): void;
  /** Fires on subscribe with the current state, then on every connect and drop. */
  onConnection?(connected: boolean): void;
}

export interface LiveHubOptions {
  url: () => string | null;
  token: () => string | null;
  /**
   * Refresh the access token. Called once after a 4401 (the token expired while the socket was
   * down; nothing refreshes it on a timer). Resolves true when a new token is ready to reconnect
   * with, false when the session has ended.
   */
  refresh?: () => Promise<boolean>;
  /** Subprotocol the server expects; the access token is sent as the second one. */
  protocol: string;
  createSocket: (url: string, protocols: string[]) => LiveSocket;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  /** 0..1, stretches each retry delay by up to that share, so clients don't all return at once. */
  jitter?: () => number;
}

const RETRY_BASE_MS = 1_000;
const RETRY_CAP_MS = 30_000;
/** A connection that lived this long counts as healthy: the next drop starts backoff over. */
const STABLE_MS = 10_000;
/** No frame for this long = dead link. Server heartbeat is ~25 s, so this allows one missed ping. */
const IDLE_MS = 45_000;
const frame = (event: 'subscribe' | 'unsubscribe', topic: string) =>
  JSON.stringify({ event, data: { topic } });

export function createLiveHub(opts: LiveHubOptions) {
  const topics = new Map<string, Set<LiveHandler>>();
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  let socket: LiveSocket | undefined;
  let open = false;
  let dead = false;
  let attempt = 0;
  let retryTimer: unknown;
  let idleTimer: unknown;
  let openedAt = 0;
  // One refresh-and-reconnect per run of 4401s: a fresh token that is still refused is final.
  let authRetried = false;
  // ponytail: dev-only trace to tell server close, our unmount and a Metro reload apart.
  const trace = (msg: string, data: object) => {
    if (typeof __DEV__ !== 'undefined' && __DEV__) console.log(`[live] ${msg}`, data);
  };

  const notify = (connected: boolean) => {
    for (const set of topics.values()) for (const h of set) h.onConnection?.(connected);
  };

  const touch = () => {
    if (idleTimer !== undefined) clearTimer(idleTimer);
    idleTimer = setTimer(onIdle, IDLE_MS);
  };

  /** Forget the current socket. Its late events are ignored from here on (socket !== s). */
  const detach = () => {
    const s = socket;
    socket = undefined;
    open = false;
    if (idleTimer !== undefined) clearTimer(idleTimer);
    idleTimer = undefined;
    return s;
  };

  function onIdle() {
    idleTimer = undefined;
    const s = detach();
    trace('idle: no frames, recycling', { subscribers: topics.size });
    s?.close();
    notify(false);
    retryLater();
  }

  function retryLater() {
    if (dead || topics.size === 0 || retryTimer !== undefined) return;
    const backoff = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** attempt++);
    const delay = backoff * (1 + (opts.jitter?.() ?? 0));
    retryTimer = setTimer(() => {
      retryTimer = undefined;
      connect();
    }, delay);
  }

  function connect() {
    if (socket || dead || topics.size === 0) return;
    const url = opts.url();
    const token = opts.token();
    if (!url || !token) return retryLater();
    const s = opts.createSocket(url, [opts.protocol, token]);
    socket = s;
    s.onopen = () => {
      if (socket !== s) return;
      open = true;
      openedAt = Date.now();
      authRetried = false;
      trace('open', { topics: topics.size });
      for (const topic of topics.keys()) s.send(frame('subscribe', topic));
      touch();
      notify(true);
    };
    s.onmessage = (e) => {
      if (socket !== s) return;
      touch();
      let msg: { event?: unknown; data?: { topic?: unknown } };
      try {
        msg = JSON.parse(String(e.data));
      } catch {
        return;
      }
      // Ping, and the {"success":true} ack the global response interceptor adds: no topic, skip.
      if (typeof msg.event !== 'string' || typeof msg.data?.topic !== 'string') return;
      const set = topics.get(msg.data.topic);
      if (!set) return;
      attempt = 0; // a real frame: the link is healthy, so backoff starts over
      for (const h of set) h.onMessage(msg.event, msg.data);
    };
    s.onclose = (e) => {
      if (socket !== s) return;
      const wasOpen = open;
      detach();
      if (wasOpen && Date.now() - openedAt >= STABLE_MS) attempt = 0;
      trace('closed', {
        code: e.code,
        reason: e.reason,
        lifetimeMs: Date.now() - openedAt,
        topics: topics.size,
      });
      notify(false);
      // Server accepts the upgrade, then refuses auth/lock with 4401. With a refresh hook, renew
      // the token and reconnect once; otherwise retrying the same token is a loop.
      if (e.code === 4401) {
        if (!opts.refresh || authRetried) {
          dead = true;
          return;
        }
        authRetried = true;
        opts.refresh().then(
          (ok) => {
            if (!ok) dead = true;
            else if (!dead && topics.size > 0 && !socket) connect();
          },
          () => retryLater(),
        );
        return;
      }
      retryLater();
    };
  }

  return {
    /** Returns the unsubscribe function. */
    subscribe(topic: string, handler: LiveHandler): () => void {
      if (topics.size === 0) {
        dead = false;
        attempt = 0;
      }
      let set = topics.get(topic);
      if (!set) topics.set(topic, (set = new Set()));
      set.add(handler);
      if (!socket) connect();
      else if (open) socket.send(frame('subscribe', topic));
      handler.onConnection?.(open);
      return () => {
        if (!set.delete(handler)) return;
        if (set.size === 0) {
          topics.delete(topic);
          if (open) socket?.send(frame('unsubscribe', topic));
        }
        if (topics.size === 0) {
          if (retryTimer !== undefined) clearTimer(retryTimer);
          retryTimer = undefined;
          trace('closing: no topics left', {});
          const s = detach();
          s?.close();
        }
      };
    },
  };
}

export type LiveHub = ReturnType<typeof createLiveHub>;
