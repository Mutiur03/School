import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLiveHub, type LiveSocket } from './live-hub';

type FakeSocket = LiveSocket & { sent: string[]; url: string; protocols: string[]; closed: number };

/** Timers are a list the test fires by hand, so backoff and idle checks are deterministic. */
function harness() {
  const sockets: FakeSocket[] = [];
  const timers: { fn: () => void; ms: number; cleared: boolean }[] = [];
  const hub = createLiveHub({
    url: () => 'ws://x/api/live',
    token: () => 'tok',
    protocol: 'live.v1',
    createSocket: (url, protocols) => {
      const s: FakeSocket = {
        url,
        protocols,
        sent: [],
        closed: 0,
        send(d: string) {
          this.sent.push(d);
        },
        close() {
          this.closed++;
        },
        onopen: null,
        onmessage: null,
        onclose: null,
      };
      sockets.push(s);
      return s;
    },
    setTimer: (fn, ms) => {
      timers.push({ fn, ms, cleared: false });
      return timers.length - 1;
    },
    clearTimer: (i) => {
      timers[i as number].cleared = true;
    },
  });
  const pending = () => timers.filter((t) => !t.cleared);
  /** Fire the one pending timer with this delay. */
  const fire = (ms: number) => {
    const t = pending().find((x) => x.ms === ms);
    assert.ok(t, `expected a pending timer of ${ms}ms, got ${pending().map((x) => x.ms)}`);
    t.cleared = true;
    t.fn();
  };
  const handler = () => {
    const seen: { events: [string, unknown][]; conn: boolean[] } = { events: [], conn: [] };
    return {
      seen,
      h: {
        onMessage: (event: string, data: unknown) => seen.events.push([event, data]),
        onConnection: (c: boolean) => seen.conn.push(c),
      },
    };
  };
  const drop = (s: FakeSocket, code = 1006) => s.onclose?.({ code });
  const frame = (topic: string, event = 'progress') =>
    JSON.stringify({ event, data: { topic, done: 3 } });
  return { hub, sockets, pending, fire, handler, drop, frame };
}

describe('live hub', () => {
  it('shares one socket across topics and routes each frame to its topic only', () => {
    const { hub, sockets, handler, frame } = harness();
    const a = handler();
    const b = handler();
    hub.subscribe('marksheet:1', a.h);
    hub.subscribe('marksheet:2', b.h);
    assert.equal(sockets.length, 1);
    assert.deepEqual(sockets[0].protocols, ['live.v1', 'tok']);
    sockets[0].onopen?.();
    assert.deepEqual(
      sockets[0].sent.map((m) => JSON.parse(m)),
      [
        { event: 'subscribe', data: { topic: 'marksheet:1' } },
        { event: 'subscribe', data: { topic: 'marksheet:2' } },
      ],
    );
    sockets[0].onmessage?.({ data: frame('marksheet:2') });
    assert.equal(a.seen.events.length, 0);
    assert.deepEqual(b.seen.events, [['progress', { topic: 'marksheet:2', done: 3 }]]);
  });

  it('ignores frames without a topic (ping, the response ack)', () => {
    const { hub, sockets, handler } = harness();
    const a = handler();
    hub.subscribe('marksheet:1', a.h);
    sockets[0].onopen?.();
    sockets[0].onmessage?.({ data: '{"event":"ping"}' });
    sockets[0].onmessage?.({ data: '{"success":true}' });
    sockets[0].onmessage?.({ data: 'not json' });
    assert.equal(a.seen.events.length, 0);
  });

  it('unsubscribes per topic and closes the socket with the last one', () => {
    const { hub, sockets, handler } = harness();
    const off1 = hub.subscribe('marksheet:1', handler().h);
    sockets[0].onopen?.();
    const off2 = hub.subscribe('marksheet:2', handler().h);
    off1();
    assert.ok(
      sockets[0].sent.some((m) => m === '{"event":"unsubscribe","data":{"topic":"marksheet:1"}}'),
    );
    assert.equal(sockets[0].closed, 0);
    off2();
    assert.equal(sockets[0].closed, 1);
  });

  it('reconnects after a drop with growing backoff, and resubscribes every topic', () => {
    const { hub, sockets, fire, drop, handler, pending } = harness();
    const a = handler();
    hub.subscribe('marksheet:1', a.h);
    hub.subscribe('marksheet:2', handler().h);
    sockets[0].onopen?.();
    drop(sockets[0]);
    assert.deepEqual(a.seen.conn, [false, true, false]);
    fire(1_000);
    assert.equal(sockets.length, 2);
    drop(sockets[1]);
    fire(2_000);
    drop(sockets[2]);
    fire(4_000);
    assert.equal(sockets.length, 4, 'keeps reconnecting, no attempt limit');
    sockets[3].onopen?.();
    assert.deepEqual(
      sockets[3].sent.map((m) => JSON.parse(m).data.topic),
      ['marksheet:1', 'marksheet:2'],
    );
    assert.equal(pending().length, 1, 'only the idle watchdog is pending while open');
  });

  it('never reconnects after 4401', () => {
    const { hub, sockets, drop, handler, pending } = harness();
    hub.subscribe('marksheet:1', handler().h);
    drop(sockets[0], 4401);
    assert.equal(pending().length, 0, 'no retry scheduled after 4401');
  });

  it('recycles a silent socket after the idle window and reconnects', () => {
    const { hub, sockets, fire, handler } = harness();
    const a = handler();
    hub.subscribe('marksheet:1', a.h);
    sockets[0].onopen?.();
    fire(45_000);
    assert.equal(sockets[0].closed, 1, 'dead socket closed');
    assert.deepEqual(a.seen.conn, [false, true, false]);
    fire(1_000);
    assert.equal(sockets.length, 2);
  });

  it('a frame restarts the idle window, so a live link is not recycled', () => {
    const { hub, sockets, pending, frame, handler } = harness();
    hub.subscribe('marksheet:1', handler().h);
    sockets[0].onopen?.();
    sockets[0].onmessage?.({ data: frame('marksheet:1') });
    assert.deepEqual(
      pending().map((t) => t.ms),
      [45_000],
      'old window cleared, one fresh window',
    );
    assert.equal(sockets[0].closed, 0);
  });
});
