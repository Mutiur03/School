import { jest } from '@jest/globals';
import type { AppVersionSource, BuildInfo } from './app-versions.js';

// ESM: mock before importing the service. rlsTransaction hands the current fake client to the callback.
let current: unknown;
jest.unstable_mockModule('@/config/prisma.js', () => ({
  prisma: {},
  rlsTransaction: (fn: (tx: unknown) => unknown) => fn(current),
}));
const { AppUsageService, toFilters } = await import('./app-usage.service.js');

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
    if (sql.includes('WITH t AS')) return [{ this_week: 5, last_week: 4, returning: 3 }];
    if (sql.includes('app_active_hours')) return [{ dow: 0, hr: 10, n: 7 }];
    if (sql.includes('GROUP BY "day"'))
      return [
        { day: d('2026-12-10'), people: 200 },
        { day: d('2026-12-12'), people: 30 },
        { day: d('2026-12-13'), people: 3 },
      ];
    if (sql.includes('FILTER')) return [{ people: 3, app: 2, web: 2 }];
    if (sql.includes('GROUP BY "school_id"')) return [{ school_id: 1, people: 3 }];
    throw new Error(sql);
  });
  const prisma = {
    $queryRaw: queryRaw,
    app_active_days: {
      findFirst: jest.fn(async () => ({ day: d('2026-12-01') })),
      groupBy: jest.fn(async (args: any) =>
        args.having
          ? []
          : [
              {
                user_role: 'student',
                user_id: 1,
                school_id: 1,
                _max: { day: d('2026-12-13') },
                _count: { _all: 3 },
              },
            ],
      ),
      findMany: jest.fn(async () => [{ user_role: 'student', user_id: 1, day: d('2026-12-13') }]),
    },
    app_active_hours: {
      findMany: jest.fn(async () => [
        // The app and the website in the same minutes count once: 0b111 | 0b110 = 3 minutes.
        { user_role: 'student', user_id: 1, day: d('2026-12-13'), hour: 9, minutes: 7n },
        { user_role: 'student', user_id: 1, day: d('2026-12-13'), hour: 9, minutes: 6n },
        { user_role: 'student', user_id: 1, day: d('2026-12-12'), hour: 9, minutes: 1n },
      ]),
    },
    auth_sessions: {
      findFirst: jest.fn(async (a: any) => (a.where.family_id === 'f1' ? { school_id: 1 } : null)),
      deleteMany: jest.fn(async () => ({ count: 1 })),
      findMany: jest.fn(async () => [
        {
          family_id: 'f1',
          client: 'native',
          device: { name: 'Pixel 7', os: 'Android 15' },
          location: 'Dhaka',
          ip: '1.2.3.4',
          created_at: ago(1),
          last_used_at: ago(0),
          expires_at: new Date(now.getTime() + 1000),
        },
        {
          family_id: 'f1',
          client: 'native',
          device: null,
          location: null,
          ip: null,
          created_at: ago(2),
          last_used_at: ago(2),
          expires_at: new Date(now.getTime() + 1000),
        },
      ]),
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
      groupBy: jest.fn(async () => [{ school_id: 1, _count: { _all: 100 } }]),
      findMany: jest.fn(async () => [
        { id: 1, name: 'Nusrat Jahan' },
        { id: 4, name: 'Arif Hasan' },
      ]),
    },
    teachers: {
      groupBy: jest.fn(async () => [{ school_id: 1, _count: { _all: 10 } }]),
      findMany: jest.fn(async () => [{ id: 2, name: 'Rahima Akter' }]),
    },
    admin: {
      groupBy: jest.fn(async () => [{ school_id: 1, _count: { _all: 2 } }]),
      findMany: jest.fn(async () => [{ id: 3, username: 'rupsha_admin' }]),
    },
  };
  const lookup = jest.fn(async (_c: string, r: string) => infos[r] ?? null);
  current = prisma;
  const svc = new AppUsageService(prisma as any, { lookup } as unknown as AppVersionSource);
  return { svc, prisma, lookup };
}

describe('AppUsageService.summary', () => {
  it('adds up people, phones, roles and versions', async () => {
    const { svc, lookup } = build();
    const s = await svc.summary({ range: 28 }, now);

    expect(s.today).toBe('2026-12-13');
    expect(s.countingSince).toBe('2026-12-01');
    expect(s.totals).toEqual({
      phones: 4,
      peopleToday: 3,
      appToday: 2,
      webToday: 2,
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
    const s = await svc.summary({ range: 28 }, now);
    expect(s.days).toHaveLength(28);
    expect(s.days.at(-1)).toEqual({ day: '2026-12-13', people: 3, before: 0, off: false });
    expect(s.days.find((x) => x.day === '2026-12-11')).toEqual({
      day: '2026-12-11',
      people: 0,
      before: 0,
      off: true,
    });
    expect(s.days.find((x) => x.day === '2026-11-20')!.people).toBeNull();
    expect(s.monthAgoSchoolDay).toBeNull(); // under three weeks counted
  });

  it('lists every school, quiet ones at 0, short names first', async () => {
    const { svc } = build();
    const s = await svc.summary({ range: 28 }, now);
    expect(s.schools).toEqual([
      { id: 1, name: 'LBPHS', peopleThisWeek: 3, people: 112 },
      { id: 3, name: 'Quiet School', peopleThisWeek: 0, people: 0 },
      { id: 2, name: 'Rupsha Girls School', peopleThisWeek: 0, people: 0 },
    ]);
  });

  it('newest installs and who cannot open the app, with names', async () => {
    const { svc } = build();
    const s = await svc.summary({ range: 28 }, now);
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

describe('AppUsageService website users and days', () => {
  it('lists website users of the week and who was active on a day', async () => {
    const { svc } = build();
    const s = await svc.summary({ range: 28 }, now);
    expect(s.webUsers.total).toBe(1);
    expect(s.webUsers.list[0]).toMatchObject({ role: 'Student', lastDay: '2026-12-13', days: 3 });
    expect(s.todayUsers).toHaveLength(1);
    expect(await svc.usersOn('2026-12-12')).toHaveLength(1);
  });
});

describe('AppUsageService retention, hours and filters', () => {
  it('returns retention, an hour grid and the filters used', async () => {
    const { svc } = build();
    const s = await svc.summary({ range: 7, role: 'student' }, now);
    expect(s.days).toHaveLength(7);
    expect(s.retention).toMatchObject({ thisWeek: 5, lastWeek: 4, returning: 3 });
    expect(s.hours[0]![10]).toBe(7);
    expect(s.filters).toEqual({ range: 7, role: 'student' });
  });

  it('turns query text into filters and ignores junk', () => {
    expect(toFilters({ range: '90', school: '2', role: 'teacher', client: 'web' })).toEqual({
      range: 90,
      school: 2,
      role: 'teacher',
      client: 'web',
    });
    expect(toFilters({ range: '5', school: 'x', role: 'root', client: 'tv' })).toEqual({
      range: 28,
      school: undefined,
      role: undefined,
      client: undefined,
    });
  });
});

describe('AppUsageService search, export and sign-out', () => {
  it('finds people by name, only of the asked role', async () => {
    const { svc } = build();
    const hits = await svc.search('ra', { range: 28, role: 'teacher' });
    expect(hits.every((h) => h.userRole === 'teacher')).toBe(true);
    expect(await svc.search('r', { range: 28 })).toEqual([]); // under two letters
  });

  it('exports one row per person, day and client', async () => {
    const { svc } = build();
    const rows = await svc.exportRows({ range: 7 }, now);
    expect(rows[0]).toMatchObject({ day: '2026-12-13', role: 'Student' });
  });

  it("signs a session out, or 404s when it isn't theirs", async () => {
    const { svc } = build();
    expect(await svc.signOut('student', 1, 'f1')).toEqual({ revoked: 1 });
    await expect(svc.signOut('student', 1, 'nope')).rejects.toThrow('Session not found');
  });

  it('lists phones idle for 4 weeks', async () => {
    const { svc } = build();
    const s = await svc.summary({ range: 28 }, now);
    expect(s.idlePhones.total).toBe(0); // every fixture phone was used today
  });
});

describe('AppUsageService.userDetail', () => {
  it("returns the person's days, phones and one session per sign-in", async () => {
    const { svc } = build();
    const u = await svc.userDetail('student', 1, now);
    expect(u.name).toBeTruthy();
    expect(u.sessions).toHaveLength(1);
    expect(u.sessions[0]).toMatchObject({
      client: 'App',
      device: 'Pixel 7 · Android 15',
      active: true,
    });
    expect(u.activeDays).toBe(1);
    expect(u.activeToday).toBe(3);
    expect(u.activeWeek).toBe(4);
  });
});

describe('AppUsageService.phones', () => {
  it('filters by version group', async () => {
    const { svc } = build();
    expect((await svc.phones('updateWaiting', now)).map((p) => p.name)).toEqual(['Rahima Akter']);
    expect(await svc.phones('all', now)).toHaveLength(4);
  });
});
