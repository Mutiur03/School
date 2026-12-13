import { jest } from '@jest/globals';
import type { AppVersionSource, BuildInfo } from './app-versions.js';

// ESM: mock before importing the service. rlsTransaction hands the current fake client to the callback.
let current: unknown;
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma: {},
  rlsTransaction: (fn: (tx: unknown) => unknown) => fn(current),
}));
const { AppUsageService } = await import('./app-usage.service.js');

const now = new Date('2026-12-13T06:00:00.000Z'); // Sun 13 Dec, noon in Dhaka
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const ago = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

const device = (id: number, o: Record<string, unknown> = {}) => ({
  id,
  user_role: 'student',
  user_id: id,
  school_id: 1,
  device: { name: `Phone ${id}`, os: 'Android 14' },
  channel: 'production',
  runtime: 'new',
  first_seen_at: ago(60),
  last_seen_at: ago(0),
  ...o,
});
const devices = [
  device(1, { first_seen_at: ago(1) }),
  device(2, { user_role: 'teacher', runtime: 'mid', first_seen_at: ago(2) }),
  device(3, { user_role: 'admin', runtime: 'old', school_id: 2 }),
  device(4, { runtime: null, channel: null }),
];
const infos: Record<string, BuildInfo> = {
  new: {
    latest: { build: 170, runtime: 'new', url: 'https://u.test/production/apk/170.apk' },
    minSupported: 160,
    build: 170,
  },
  mid: {
    latest: { build: 170, runtime: 'new', url: 'https://u.test/production/apk/170.apk' },
    minSupported: 160,
    build: 165,
  },
  old: {
    latest: { build: 170, runtime: 'new', url: 'https://u.test/production/apk/170.apk' },
    minSupported: 160,
    build: 151,
  },
};

function build() {
  const queryRaw = jest.fn(async (strings: TemplateStringsArray) => {
    const sql = strings.join('?');
    if (sql.includes('GROUP BY "day"'))
      return [
        { day: d('2026-12-10'), people: 200 },
        { day: d('2026-12-12'), people: 30 },
        { day: d('2026-12-13'), people: 3 },
      ];
    if (sql.includes('FILTER')) return [{ people: 3, app: 2 }];
    if (sql.includes('GROUP BY "school_id"')) return [{ school_id: 1, people: 3 }];
    throw new Error(sql);
  });
  const prisma = {
    $queryRaw: queryRaw,
    app_active_days: {
      findFirst: jest.fn(async () => ({ day: d('2026-12-01') })),
      findMany: jest.fn(async () => [{ user_role: 'student', user_id: 1, day: d('2026-12-13') }]),
    },
    app_devices: {
      findMany: jest.fn(async (args: any) =>
        args?.orderBy
          ? [...devices].sort((a, b) => b.last_seen_at.getTime() - a.last_seen_at.getTime())
          : devices,
      ),
    },
    school: {
      findMany: jest.fn(async () => [
        { id: 1, name: 'Lalbagh Pilot High School', shortName: 'LBPHS' },
        { id: 2, name: 'Rupsha Girls School', shortName: null },
        { id: 3, name: 'Quiet School', shortName: '' },
      ]),
    },
    students: {
      findMany: jest.fn(async () => [
        { id: 1, name: 'Nusrat Jahan' },
        { id: 4, name: 'Arif Hasan' },
      ]),
    },
    teachers: { findMany: jest.fn(async () => [{ id: 2, name: 'Rahima Akter' }]) },
    admin: { findMany: jest.fn(async () => [{ id: 3, username: 'rupsha_admin' }]) },
  };
  const lookup = jest.fn(async (_c: string, r: string) => infos[r] ?? null);
  current = prisma;
  const svc = new AppUsageService(prisma as any, { lookup } as unknown as AppVersionSource);
  return { svc, prisma, lookup };
}

describe('AppUsageService.summary', () => {
  it('adds up people, phones, roles and versions', async () => {
    const { svc, lookup } = build();
    const s = await svc.summary(now);

    expect(s.today).toBe('2026-12-13');
    expect(s.countingSince).toBe('2026-12-01');
    expect(s.totals).toEqual({
      phones: 4,
      peopleToday: 3,
      appToday: 2,
      webToday: 1,
      newThisMonth: 2,
      cantOpen: 1,
    });
    expect(s.versions).toEqual({ upToDate: 1, updateWaiting: 1, cantOpen: 1, unknown: 1 });
    expect(s.roles).toEqual({ student: 2, teacher: 1, admin: 1 });
    expect(s.newRoles).toEqual({ student: 1, teacher: 1, admin: 0 });
    expect(lookup).toHaveBeenCalledTimes(3); // once per runtime in use
    expect(s.downloadUrl).toBe('https://u.test/production/apk/170.apk');
  });

  it('gives 28 days, Fri and Sat marked off, nothing before counting started', async () => {
    const { svc } = build();
    const s = await svc.summary(now);
    expect(s.days).toHaveLength(28);
    expect(s.days.at(-1)).toEqual({ day: '2026-12-13', people: 3, off: false });
    expect(s.days.find((x) => x.day === '2026-12-11')).toEqual({
      day: '2026-12-11',
      people: 0,
      off: true,
    });
    expect(s.days.find((x) => x.day === '2026-11-20')!.people).toBeNull();
    expect(s.monthAgoSchoolDay).toBeNull(); // under three weeks counted
  });

  it('lists every school, quiet ones at 0, short names first', async () => {
    const { svc } = build();
    const s = await svc.summary(now);
    expect(s.schools).toEqual([
      { id: 1, name: 'LBPHS', peopleThisWeek: 3 },
      { id: 3, name: 'Quiet School', peopleThisWeek: 0 },
      { id: 2, name: 'Rupsha Girls School', peopleThisWeek: 0 },
    ]);
  });

  it('newest installs and who cannot open the app, with names', async () => {
    const { svc } = build();
    const s = await svc.summary(now);
    expect(s.newest.map((p) => p.name)).toEqual([
      'Nusrat Jahan',
      'Rahima Akter',
      'rupsha_admin',
      'Arif Hasan',
    ]);
    expect(s.newest[0]).toMatchObject({
      role: 'Student',
      school: 'LBPHS',
      phone: 'Phone 1',
      usedWebToday: true,
    });
    expect(s.cantOpen).toEqual([
      expect.objectContaining({
        name: 'rupsha_admin',
        role: 'Admin',
        school: 'Rupsha Girls School',
        status: 'cantOpen',
        build: 151,
      }),
    ]);
  });
});

describe('AppUsageService.phones', () => {
  it('filters by version group', async () => {
    const { svc } = build();
    expect((await svc.phones('updateWaiting', now)).map((p) => p.name)).toEqual(['Rahima Akter']);
    expect(await svc.phones('all', now)).toHaveLength(4);
  });
});
