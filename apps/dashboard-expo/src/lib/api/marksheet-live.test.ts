import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyLivePush, liveUrl, parseMarksheetStatus } from './marksheet-status';

const status = (ready: number, stale: number, staleItems: { class: number; section: string }[]) =>
  parseMarksheetStatus({
    pending: 0,
    generating: 0,
    ready: 402,
    failed: 0,
    total: 402,
    done: 402,
    bundles: { ready, total: ready, done: ready - stale, stale, staleItems },
  });

describe('liveUrl', () => {
  it('maps http(s) to ws(s) and adds the dev tenant', () => {
    assert.equal(liveUrl('https://api.example.com/', null), 'wss://api.example.com/api/live');
    assert.equal(
      liveUrl('http://192.168.1.5:5000', 'school.localhost'),
      'ws://192.168.1.5:5000/api/live?tenant=school.localhost',
    );
  });

  it('falls back to the page origin on same-origin web, and is null with no origin at all', () => {
    assert.equal(liveUrl('', null, 'https://s.example.com'), 'wss://s.example.com/api/live');
    assert.equal(liveUrl('', null, null), null);
  });
});

describe('applyLivePush', () => {
  it('keeps the last stale list and recounts done from it', () => {
    const prev = status(10, 2, [
      { class: 6, section: 'A' },
      { class: 7, section: 'B' },
    ]);
    const next = status(11, 0, []);
    const merged = applyLivePush(prev, next);
    assert.deepEqual(merged.bundles.staleItems, [
      { class: 6, section: 'A' },
      { class: 7, section: 'B' },
    ]);
    assert.equal(merged.bundles.stale, 2);
    assert.equal(merged.bundles.done, 9);
  });

  it('takes the push as-is when there is no previous status', () => {
    const next = status(5, 0, []);
    assert.equal(applyLivePush(undefined, next), next);
  });
});
