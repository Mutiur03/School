/**
 * Live queries: the server says which tables changed, and every query that read one of them is
 * fetched again. No screen has to opt in.
 *
 * - Each GET answers with `X-Live-Reads: marks,students` (server live-reads.interceptor.ts).
 *   LiveQueryClient notes which query a request belongs to and keeps that list per query.
 * - The live socket's `changes` topic names the tables that changed (server live.gateway.ts);
 *   startLiveSync() turns that into refetches.
 *
 * A request belongs to the query whose queryFn started it synchronously, or to every query on the
 * stack when a queryFn calls fetchQuery. Requests made after an `await` are not linked: such a
 * query names the tables itself with `meta: { reads: [...] }`.
 */
import {
  QueryClient,
  skipToken,
  type DefaultedQueryObserverOptions,
  type Query,
  type QueryKey,
} from '@tanstack/react-query';
import type { LiveHub } from '../api/live-hub';

export const LIVE_READS_HEADER = 'X-Live-Reads';
export const CHANGES_TOPIC = 'changes';

interface Fetched {
  /** When the latest fetch started: data can only miss a change made after this. */
  startedAt: number;
  reads: Set<string>;
  /** The server named the reads at least once. Until then any change counts. */
  known: boolean;
}

const wrapped = new WeakSet<object>();

export class LiveQueryClient extends QueryClient {
  private readonly fetched = new Map<string, Fetched>();
  /** Queries whose queryFn is running synchronously right now, outermost first. */
  private stack: Fetched[] = [];

  constructor(config?: ConstructorParameters<typeof QueryClient>[0]) {
    super(config);
    this.getQueryCache().subscribe((e) => {
      if (e.type === 'removed') this.fetched.delete(e.query.queryHash);
    });
  }

  // Every observer and fetchQuery passes through here, so this is the one place to wrap queryFn.
  override defaultQueryOptions(options: never): never {
    const o = super.defaultQueryOptions(options) as DefaultedQueryObserverOptions;
    const fn = o.queryFn;
    if (typeof fn !== 'function' || (fn as unknown) === skipToken || wrapped.has(fn)) {
      return o as never;
    }
    const queryFn: typeof fn = (ctx) => {
      const outer = this.stack;
      this.stack = [...outer, this.begin(o.queryHash)];
      try {
        return fn(ctx);
      } finally {
        this.stack = outer;
      }
    };
    wrapped.add(queryFn);
    return { ...o, queryFn } as never;
  }

  private begin(hash: string): Fetched {
    let f = this.fetched.get(hash);
    if (!f) this.fetched.set(hash, (f = { startedAt: 0, reads: new Set(), known: false }));
    f.startedAt = Date.now();
    return f;
  }

  /** API client hook: called as a GET starts, returns what to do with its response headers. */
  trackRequest = (): ((headers: Headers) => void) | undefined => {
    const owners = this.stack;
    if (owners.length === 0) return undefined;
    return (headers) => {
      const list = headers.get(LIVE_READS_HEADER);
      if (list === null) return;
      for (const f of owners) {
        f.known = true;
        for (const table of list.split(',')) if (table) f.reads.add(table);
      }
    };
  };

  fetchStartedAt(q: Query): number {
    return this.fetched.get(q.queryHash)?.startedAt ?? q.state.dataUpdatedAt;
  }

  /** Is the query's data older than the last change to something it read? */
  isOutdated(q: Query, changedAt: ReadonlyMap<string, number>, allChangedAt: number): boolean {
    if (q.state.data === undefined) return false;
    const since = this.fetchStartedAt(q);
    if (allChangedAt >= since) return true;
    const extra = Array.isArray(q.meta?.reads) ? (q.meta.reads as string[]) : [];
    const f = this.fetched.get(q.queryHash);
    if (!f?.known && extra.length === 0) {
      return [...changedAt.values()].some((at) => at >= since);
    }
    return [...(f?.reads ?? []), ...extra].some((t) => (changedAt.get(t) ?? -1) >= since);
  }
}

export interface LiveSyncOptions {
  client: LiveQueryClient;
  hub: Pick<LiveHub, 'subscribe'>;
  /** Only queries under this key are refreshed (one school's). */
  scope: QueryKey;
  /** Refetches start at a random moment within this window, so a school's phones don't all ask at once. */
  spreadMs: number;
  /** The same after a gap in the feed, when everything on screen is refetched. */
  resyncSpreadMs: number;
  /** A query is refetched at most this often. */
  minGapMs: number;
  random?: () => number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Keeps the queries under `scope` current until the returned function is called. */
export function startLiveSync(o: LiveSyncOptions): () => void {
  const { client } = o;
  const random = o.random ?? Math.random;
  const changedAt = new Map<string, number>();
  let allChangedAt = 0;
  // Changes are known without a gap up to here; null while the socket is up.
  let gapSince: number | null = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dueAt = Infinity;

  const schedule = (delay: number) => {
    const at = Date.now() + delay;
    if (at >= dueAt) return;
    clearTimeout(timer);
    dueAt = at;
    timer = setTimeout(refresh, delay);
  };

  /** Outdated and not already dealt with: an unwatched one marked stale refetches when it is shown. */
  const pending = (q: Query) =>
    q.state.fetchStatus === 'idle' &&
    (!q.state.isInvalidated || q.isActive()) &&
    client.isOutdated(q, changedAt, allChangedAt);

  function refresh() {
    timer = undefined;
    dueAt = Infinity;
    const now = Date.now();
    let wait = Infinity;
    const ready = new Set<string>();
    for (const q of client.getQueryCache().findAll({ queryKey: o.scope })) {
      if (!pending(q)) continue;
      const left = client.fetchStartedAt(q) + o.minGapMs - now;
      if (left > 0 && q.isActive()) wait = Math.min(wait, left);
      else ready.add(q.queryHash);
    }
    if (ready.size) void client.invalidateQueries({ predicate: (q) => ready.has(q.queryHash) });
    if (wait !== Infinity) schedule(wait);
  }

  const note = (changes: unknown) => {
    if (!isRecord(changes)) return;
    const now = Date.now();
    for (const [table, age] of Object.entries(changes)) {
      if (typeof age !== 'number') continue;
      changedAt.set(table, Math.max(changedAt.get(table) ?? 0, now - age));
    }
  };
  const resync = () => {
    allChangedAt = Date.now();
    schedule(random() * o.resyncSpreadMs);
  };

  const unsubscribeHub = o.hub.subscribe(CHANGES_TOPIC, {
    onMessage: (event, data) => {
      if (!isRecord(data)) return;
      if (event === 'resync') return resync();
      note(data.changes);
      if (event === 'ready') {
        const covered = typeof data.covered === 'number' ? data.covered : 0;
        const missed = gapSince !== null && Date.now() - covered > gapSince;
        gapSince = null;
        if (missed) return resync();
      }
      schedule(random() * o.spreadMs);
    },
    onConnection: (up) => {
      if (!up) gapSince ??= Date.now();
    },
  });

  // A change that lands while a query is loading: its answer may predate the change.
  const unsubscribeCache = client.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' || e.action.type !== 'success') return;
    if (o.scope.some((part, i) => e.query.queryKey[i] !== part)) return;
    if (client.isOutdated(e.query, changedAt, allChangedAt)) schedule(random() * o.spreadMs);
  });

  return () => {
    clearTimeout(timer);
    unsubscribeHub();
    unsubscribeCache();
  };
}
