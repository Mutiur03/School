import { jest } from '@jest/globals';
import { AppVersionSource, statusOf, type BuildInfo } from './app-versions.js';

const info = (o: Partial<BuildInfo> = {}): BuildInfo => ({
  latest: { build: 170, runtime: 'new', url: 'https://x.test/production/apk/170.apk' },
  minSupported: 160,
  build: 165,
  ...o,
});

describe('statusOf', () => {
  it('mirrors the app prompt', () => {
    expect(statusOf(null, 'old')).toBe('unknown');
    expect(statusOf(info(), null)).toBe('unknown');
    expect(statusOf(info(), 'new')).toBe('upToDate');
    expect(statusOf(info({ latest: null }), 'old')).toBe('upToDate');
    expect(statusOf(info(), 'old')).toBe('updateWaiting');
    expect(statusOf(info({ build: 151 }), 'old')).toBe('cantOpen');
    expect(statusOf(info({ build: null }), 'old')).toBe('updateWaiting');
  });
});

describe('AppVersionSource', () => {
  const body = {
    latest: { build: 170, runtime: 'new', url: 'https://x.test/a.apk', sizeBytes: 1, notes: '' },
    minSupported: 160,
    yours: { build: 151, selfInstall: true },
  };
  const ok = (b: unknown) => ({ ok: true, json: async () => b }) as Response;

  it('asks the worker once per channel and runtime, then caches', async () => {
    const fetcher = jest.fn(async () => ok(body));
    let t = 0;
    const src = new AppVersionSource('https://w.test/', fetcher as any, () => t);
    const a = await src.lookup('production', 'r 1');
    expect(a).toEqual({
      latest: { build: 170, runtime: 'new', url: 'https://x.test/a.apk' },
      minSupported: 160,
      build: 151,
    });
    expect((fetcher.mock.calls[0] as any)[0]).toBe(
      'https://w.test/app-version?channel=production&runtime=r%201',
    );
    await src.lookup('production', 'r 1');
    expect(fetcher).toHaveBeenCalledTimes(1);
    t = 6 * 60 * 1000;
    await src.lookup('production', 'r 1');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('returns null when the worker fails, and drops a non-https link', async () => {
    const down = new AppVersionSource('https://w.test', (async () => {
      throw new Error('down');
    }) as any);
    expect(await down.lookup('production', 'r')).toBeNull();
    const bad = new AppVersionSource('https://w.test', (async () =>
      ok({ ...body, latest: { ...body.latest, url: 'http://x' } })) as any);
    expect((await bad.lookup('production', 'r'))!.latest).toBeNull();
  });
});
