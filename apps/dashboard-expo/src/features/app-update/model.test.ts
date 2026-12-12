import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appVersionUrl,
  decideOffer,
  formatMb,
  parseAppVersion,
  parseSnooze,
  percent,
  shouldPrompt,
  SNOOZE_MS,
  stateFromDisk,
  type AppVersionInfo,
  type UpdateOffer,
} from './model';

const latest = {
  build: 58,
  runtime: 'r58',
  sizeBytes: 43_000_000,
  notes: ['Tablets turn sideways'],
  url: 'https://updates.test/staging/apk/dashboard-expo-staging-58.apk',
};
const info = (patch: Partial<AppVersionInfo> = {}): AppVersionInfo => ({
  latest,
  minSupported: 0,
  yours: { build: 52, selfInstall: true },
  ...patch,
});

test('parseAppVersion keeps valid fields and drops junk', () => {
  const parsed = parseAppVersion({
    latest: { ...latest, notes: ['  a  ', 3, '', 'x'.repeat(200)] },
    minSupported: 'nope',
    yours: { build: 52, selfInstall: 'yes' },
  });
  assert.equal(parsed?.latest?.build, 58);
  assert.deepEqual(parsed?.latest?.notes, ['a', 'x'.repeat(120)]);
  assert.equal(parsed?.minSupported, 0);
  assert.deepEqual(parsed?.yours, { build: 52, selfInstall: false });
  assert.equal(parseAppVersion('x'), null);
  assert.equal(parseAppVersion({ latest: { ...latest, url: 'http://plain' } })?.latest, null);
});

test('no offer when nothing is released or this is the latest binary', () => {
  assert.equal(decideOffer(info({ latest: null }), 'r52').kind, 'none');
  assert.equal(decideOffer(info(), 'r58').kind, 'none');
  assert.equal(decideOffer(info({ yours: { build: 60, selfInstall: true } }), 'r60').kind, 'none');
  assert.equal(decideOffer(null, 'r52').kind, 'none');
  assert.equal(decideOffer(info(), null).kind, 'none');
});

test('soft offer for an older binary, blocked below minSupported', () => {
  const soft: UpdateOffer = decideOffer(info(), 'r52');
  assert.equal(soft.kind, 'soft');
  assert.equal('selfInstall' in soft && soft.selfInstall, true);
  assert.equal(decideOffer(info({ minSupported: 52 }), 'r52').kind, 'soft');
  assert.equal(decideOffer(info({ minSupported: 53 }), 'r52').kind, 'blocked');
});

test('an unrecorded binary gets the soft offer, browser install, never a block', () => {
  const offer: UpdateOffer = decideOffer(info({ yours: null, minSupported: 58 }), 'r40');
  assert.equal(offer.kind, 'soft');
  assert.equal('selfInstall' in offer && offer.selfInstall, false);
});

test('launch prompt: once per build, again after the snooze', () => {
  const offer = decideOffer(info(), 'r52');
  const now = 1_000_000;
  assert.equal(shouldPrompt(offer, null, now), true);
  assert.equal(shouldPrompt(offer, { build: 58, until: now + SNOOZE_MS }, now), false);
  assert.equal(shouldPrompt(offer, { build: 58, until: now - 1 }, now), true);
  assert.equal(shouldPrompt(offer, { build: 57, until: now + SNOOZE_MS }, now), true);
  assert.equal(shouldPrompt(decideOffer(info({ minSupported: 55 }), 'r52'), null, now), false);
});

test('parseSnooze', () => {
  assert.deepEqual(parseSnooze('{"build":58,"until":5}'), { build: 58, until: 5 });
  assert.equal(parseSnooze('{'), null);
  assert.equal(parseSnooze(null), null);
});

test('sizes and percent', () => {
  assert.equal(formatMb(43_000_000), '41 MB');
  assert.equal(formatMb(8_800_000), '8.4 MB');
  assert.equal(percent(50, 200), 25);
  assert.equal(percent(5, 0), 0);
  assert.equal(percent(300, 200), 100);
});

test('app-version URL sits next to the manifest', () => {
  assert.equal(
    appVersionUrl('https://expo-updates.mutiurrahman.com/manifest', 'staging', 'abc'),
    'https://expo-updates.mutiurrahman.com/app-version?channel=staging&runtime=abc',
  );
});

test('a partial file on disk resumes; a full one is ready; an oversized one starts over', () => {
  assert.deepEqual(stateFromDisk(0, 100), { phase: 'idle' });
  assert.deepEqual(stateFromDisk(40, 100), { phase: 'paused', written: 40, total: 100 });
  assert.deepEqual(stateFromDisk(100, 100), { phase: 'ready' });
  assert.deepEqual(stateFromDisk(140, 100), { phase: 'idle' });
});
