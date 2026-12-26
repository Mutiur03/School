import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { QueryObserver } from '@tanstack/react-query';
import { createApiClient } from '../api/client';
import type { LiveHandler } from '../api/live-hub';
import { LiveQueryClient, startLiveSync } from './live-query-client';

const MIN_GAP = 100;
const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
const tick = async (ms: number) => {
  // In steps, so a timer started by a promise callback still fires inside the window.
  for (let t = 0; t < ms; t += 10) {
    await flush();
    mock.timers.tick(10);
  }
  await flush();
};

function setup() {
  const reads: Record<string, string | null> = {
    '/marks': 'marks,exams',
    '/fees': 'fee_receipts',
    '/none': '',
    '/old-server': null,
  };
  const calls: string[] = [];
  const holds = new Map<string, Promise<void>>();
  const client = new LiveQueryClient({ defaultOptions: { queries: { retry: false } } });
  const api = createApiClient({
    baseUrl: '',
    trackRequest: client.trackRequest,
    fetch: (async (url: string) => {
      calls.push(url);
      await holds.get(url);
      const header = reads[url];
      return new Response(JSON.stringify({ success: true, data: calls.length }), {
        headers: {
          'content-type': 'application/json',
          ...(header == null ? {} : { 'X-Live-Reads': header }),
        },
      });
    }) as unknown as typeof fetch,
  });
  let handler!: LiveHandler;
  const stop = startLiveSync({
    client,
    hub: { subscribe: (_topic, h) => ((handler = h), () => undefined) },
    scope: ['tenant', 'a'],
    spreadMs: 0,
    resyncSpreadMs: 0,
    minGapMs: MIN_GAP,
    random: () => 0,
  });
  const watch = (name: string, queryFn: () => Promise<unknown>, more: object = {}) =>
    new QueryObserver(client, { queryKey: ['tenant', 'a', name], queryFn, ...more }).subscribe(
      () => undefined,
    );
  const send = (event: string, data: object = {}) =>
    handler.onMessage(event, { topic: 'changes', ...data });
  const count = (url: string) => calls.filter((c) => c === url).length;
  return {
    client,
    api,
    watch,
    send,
    count,
    holds,
    stop,
    conn: (up: boolean) => handler.onConnection?.(up),
  };
}

describe('live queries', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 }));
  afterEach(() => mock.timers.reset());

  it('refetches only the queries that read the changed table', async () => {
    const t = setup();
    t.watch('marks', () => t.api.get('/marks'));
    t.watch('fees', () => t.api.get('/fees'));
    t.watch('none', () => t.api.get('/none'));
    await tick(200);
    t.send('changed', { changes: { exams: 0 } });
    await tick(200);
    assert.deepEqual([t.count('/marks'), t.count('/fees'), t.count('/none')], [2, 1, 1]);
    await tick(1_000);
    assert.equal(t.count('/marks'), 2, 'one change, one refetch');
  });

  it('refetches on any change when the server never named the reads', async () => {
    const t = setup();
    t.watch('old', () => t.api.get('/old-server'));
    await tick(200);
    t.send('changed', { changes: { notices: 0 } });
    await tick(200);
    assert.equal(t.count('/old-server'), 2);
  });

  it('skips a change older than the data', async () => {
    const t = setup();
    t.watch('marks', () => t.api.get('/marks'));
    await tick(200);
    t.send('changed', { changes: { marks: 5_000 } });
    await tick(200);
    assert.equal(t.count('/marks'), 1);
  });

  it('fetches again when the change lands during the fetch', async () => {
    const t = setup();
    let release!: () => void;
    t.holds.set('/marks', new Promise((r) => (release = r)));
    t.watch('marks', () => t.api.get('/marks'));
    await tick(50);
    t.send('changed', { changes: { marks: 0 } });
    await tick(50);
    assert.equal(t.count('/marks'), 1);
    t.holds.delete('/marks');
    release();
    await tick(200);
    assert.equal(t.count('/marks'), 2);
  });

  it('limits how often one query is refetched', async () => {
    const t = setup();
    t.watch('marks', () => t.api.get('/marks'));
    await tick(200);
    for (let i = 0; i < 20; i++) {
      t.send('changed', { changes: { marks: 0 } });
      await tick(10);
    }
    await tick(300);
    assert.ok(t.count('/marks') >= 3 && t.count('/marks') <= 5, `got ${t.count('/marks')}`);
  });

  it('counts the requests of nested fetchQuery calls and the tables named in meta', async () => {
    const t = setup();
    const home = () =>
      t.client.fetchQuery({
        queryKey: ['tenant', 'a', 'shared'],
        queryFn: () => t.api.get('/fees'),
        staleTime: 0,
      });
    t.watch('home', home, { meta: { reads: ['holidays'] } });
    await tick(200);
    t.send('changed', { changes: { marks: 0 } });
    await tick(200);
    assert.equal(t.count('/fees'), 1);
    t.send('changed', { changes: { fee_receipts: 0 } });
    await tick(200);
    assert.equal(t.count('/fees'), 2);
    t.send('changed', { changes: { holidays: 0 } });
    await tick(200);
    assert.equal(t.count('/fees'), 3);
  });

  it('marks a query nobody watches stale without fetching it', async () => {
    const t = setup();
    t.watch('marks', () => t.api.get('/marks'))();
    await tick(200);
    t.send('changed', { changes: { marks: 0 } });
    await tick(500);
    assert.equal(t.count('/marks'), 1);
    assert.equal(t.client.getQueryState(['tenant', 'a', 'marks'])?.isInvalidated, true);
  });

  it('after a reconnect refetches everything only if changes may have been missed', async () => {
    const t = setup();
    t.watch('fees', () => t.api.get('/fees'));
    await tick(200);
    t.send('ready', { changes: {}, covered: 60_000 });
    t.conn(false);
    await tick(1_000);
    t.conn(true);
    t.send('ready', { changes: { marks: 500 }, covered: 60_000 });
    await tick(200);
    assert.equal(t.count('/fees'), 1, 'the server recorded the whole outage');
    t.conn(false);
    await tick(1_000);
    t.conn(true);
    t.send('ready', { changes: {}, covered: 300 });
    await tick(200);
    assert.equal(t.count('/fees'), 2, 'the server restarted during the outage');
    t.send('resync');
    await tick(200);
    assert.equal(t.count('/fees'), 3);
  });

  it('leaves other schools alone and stops when told to', async () => {
    const t = setup();
    new QueryObserver(t.client, {
      queryKey: ['tenant', 'b', 'marks'],
      queryFn: () => t.api.get('/marks'),
    }).subscribe(() => undefined);
    t.watch('fees', () => t.api.get('/fees'));
    await tick(200);
    t.send('changed', { changes: { marks: 0 } });
    await tick(200);
    assert.equal(t.count('/marks'), 1);
    t.send('changed', { changes: { fee_receipts: 0 } });
    t.stop();
    await tick(200);
    assert.equal(t.count('/fees'), 1);
  });
});
