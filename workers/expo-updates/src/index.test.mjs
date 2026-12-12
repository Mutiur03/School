import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from './index.js';

const objects = {
  'staging/latest/abc123/android.json': { body: '{"id":"u1"}' },
  'staging/updates/u1/files/h1': {
    body: 'js',
    httpMetadata: { contentType: 'application/javascript' },
  },
  'staging/logs/2026-10-20-publish-u1.json': { body: '{"event":"publish"}' },
};
const env = { UPDATES: { get: async (key) => objects[key] ?? null } };
const get = (path, headers) =>
  worker.fetch(new Request(`https://updates.test${path}`, { headers }), env);

const valid = {
  'expo-protocol-version': '1',
  'expo-platform': 'android',
  'expo-runtime-version': 'abc123',
  'expo-channel-name': 'staging',
};

test('returns the channel manifest with protocol headers', async () => {
  const res = await get('/manifest', valid);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('expo-protocol-version'), '1');
  assert.equal(res.headers.get('cache-control'), 'private, max-age=0');
  assert.equal(await res.text(), '{"id":"u1"}');
});

test('channels are isolated: production never sees a staging update', async () => {
  const res = await get('/manifest', { ...valid, 'expo-channel-name': 'production' });
  assert.equal(res.status, 404);
});

test('rejects path traversal in headers', async () => {
  const res = await get('/manifest', { ...valid, 'expo-channel-name': '../x' });
  assert.equal(res.status, 400);
});

test('serves update files immutably with stored content type', async () => {
  const res = await get('/staging/updates/u1/files/h1');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/javascript');
  assert.match(res.headers.get('cache-control'), /immutable/);
});

test('logs and manifests are never served as files', async () => {
  assert.equal((await get('/staging/logs/2026-10-20-publish-u1.json')).status, 404);
  assert.equal((await get('/staging/latest/abc123/android.json')).status, 404);
});

const apkBytes = 'APKDATA0123456789';
const apkObjects = {
  'staging/apk/latest.json': {
    json: async () => ({
      build: 58,
      runtime: 'r58',
      sizeBytes: apkBytes.length,
      notes: ['Tablets turn sideways', 7],
      file: 'dashboard-expo-staging-58.apk',
      minSupported: 50,
    }),
  },
  'staging/apk/builds/r52.json': { json: async () => ({ build: 52, selfInstall: false }) },
  'staging/apk/builds/r58.json': { json: async () => ({ build: 58, selfInstall: true }) },
};
const bucket = {
  get: async (key, options) => {
    if (key === 'staging/apk/dashboard-expo-staging-58.apk') {
      const header = options?.range?.get('range');
      if (!header) return { body: apkBytes, size: apkBytes.length, httpEtag: '"e"' };
      const offset = Number(/bytes=(\d+)-/.exec(header)[1]);
      if (offset >= apkBytes.length) throw new Error('InvalidRange');
      return {
        body: apkBytes.slice(offset),
        size: apkBytes.length,
        httpEtag: '"e"',
        range: { offset },
      };
    }
    return apkObjects[key] ?? null;
  },
  head: async (key) =>
    key === 'staging/apk/dashboard-expo-staging-58.apk' ? { size: apkBytes.length } : null,
};
const apkGet = (path, headers) =>
  worker.fetch(new Request(`https://updates.test${path}`, { headers }), { UPDATES: bucket });

test('app-version: latest build, block floor and this binary', async () => {
  const res = await apkGet('/app-version?channel=staging&runtime=r52');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    latest: {
      build: 58,
      runtime: 'r58',
      sizeBytes: apkBytes.length,
      notes: ['Tablets turn sideways'],
      url: 'https://updates.test/staging/apk/dashboard-expo-staging-58.apk',
    },
    minSupported: 50,
    yours: { build: 52, selfInstall: false },
  });
});

test('app-version: unknown runtime and empty channel', async () => {
  const unknown = await (await apkGet('/app-version?channel=staging&runtime=old')).json();
  assert.equal(unknown.yours, null);
  const empty = await (await apkGet('/app-version?channel=production&runtime=r58')).json();
  assert.deepEqual(empty, { latest: null, minSupported: 0, yours: null });
});

test('app-version: rejects unsafe channel', async () => {
  assert.equal((await apkGet('/app-version?channel=../x&runtime=r1')).status, 400);
});

test('serves an APK whole and from an offset', async () => {
  const whole = await apkGet('/staging/apk/dashboard-expo-staging-58.apk');
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'application/vnd.android.package-archive');
  assert.equal(whole.headers.get('content-length'), String(apkBytes.length));
  assert.equal(await whole.text(), apkBytes);

  const part = await apkGet('/staging/apk/dashboard-expo-staging-58.apk', { range: 'bytes=10-' });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 10-16/${apkBytes.length}`);
  assert.equal(await part.text(), apkBytes.slice(10));
});

test('a range past the end answers 416 with the real size', async () => {
  const res = await apkGet('/staging/apk/dashboard-expo-staging-58.apk', { range: 'bytes=99-' });
  assert.equal(res.status, 416);
  assert.equal(res.headers.get('content-range'), `bytes */${apkBytes.length}`);
});

test('only .apk files under apk/ are served', async () => {
  assert.equal((await apkGet('/staging/apk/latest.json')).status, 404);
  assert.equal((await apkGet('/staging/apk/builds/r58.json')).status, 404);
});
