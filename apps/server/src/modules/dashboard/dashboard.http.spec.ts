import { denied, describeHttp, run, setupWorld, teardownWorld } from '../../test/http-world.js';
import type { World } from '../../test/http-world.js';
import { FIXTURE_YEAR } from '../../test/two-schools.fixture.js';

describeHttp('dashboard (http)', () => {
  let w: World;
  beforeAll(async () => {
    w = await setupWorld();
  });
  afterAll(async () => {
    await teardownWorld(w);
  });

  test('roles: admin only, own school only', async () => {
    await run(w, [...denied('get', '/api/dashboard')]);
  });

  test('overview counts only the host school', async () => {
    const { bodies } = await run(w, [
      { method: 'get', path: '/api/dashboard', as: 'adminA', expect: 200 },
      { method: 'get', path: '/api/dashboard', as: 'adminB', host: 'b', expect: 200 },
    ]);
    const [a, b] = bodies.map((x) => x.data.overview);
    // each fixture school has one student, one teacher and one event
    for (const d of [a, b]) {
      expect(d.quickStats).toEqual({ students: 1, teachers: 1, events: 1 });
      expect(d).toMatchObject({ announcements: [], examSchedule: [] });
    }
    expect(a.events.map((e: any) => e.title)).toEqual(['Event a']);
    expect(b.events.map((e: any) => e.title)).toEqual(['Event b']);
  });

  test('attendance series: windows 7/15/30 only', async () => {
    await run(w, [
      {
        method: 'get',
        path: '/api/dashboard',
        as: 'adminA',
        expect: 200,
        check: (b) => {
          expect(b.data.attendance).toHaveLength(7);
          // every day says whether the school was closed; fixtures keep Friday and Saturday off
          for (const p of b.data.attendance) {
            const weekday = new Date(`${p.sort_date}T00:00:00Z`).getUTCDay();
            expect(p.off).toBe(weekday === 5 || weekday === 6 ? 'weekly' : null);
          }
        },
      },
      {
        method: 'get',
        path: '/api/dashboard?days=15',
        as: 'adminA',
        expect: 200,
        check: (b) => expect(b.data.attendance).toHaveLength(15),
      },
      {
        method: 'get',
        path: '/api/dashboard?days=30',
        as: 'adminA',
        expect: 200,
        check: (b) => expect(b.data.attendance).toHaveLength(30),
      },
      {
        method: 'get',
        path: '/api/dashboard?days=9',
        as: 'adminA',
        expect: 400,
        check: (b) => expect(b.message).toMatch(/7, 15, 30/),
      },
      {
        method: 'get',
        path: '/api/dashboard?days=abc',
        as: 'adminA',
        expect: 400,
      },
      {
        method: 'get',
        path: '/api/dashboard?attendanceDays=7',
        as: 'adminA',
        expect: 400,
      },
    ]);
  });

  test('attention: today in Dhaka, own school only', async () => {
    const { bodies } = await run(w, [
      { method: 'get', path: '/api/dashboard', as: 'adminA', expect: 200 },
      { method: 'get', path: '/api/dashboard', as: 'adminB', host: 'b', expect: 200 },
    ]);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
    const thisYear = Number(today.slice(0, 4)) === FIXTURE_YEAR;
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const weeklyOff = weekday === 5 ? 'Friday' : weekday === 6 ? 'Saturday' : null;
    for (const { data: all } of bodies) {
      const data = all.attention;
      // each fixture school has one student in class 6A and no attendance yet
      expect(data).toEqual({
        date: today,
        holiday: null,
        weeklyOff,
        attendance: thisYear
          ? { classes: 1, marked: 0, missing: [{ level: 6, section: 'A' }] }
          : { classes: 0, marked: 0, missing: [] },
        galleryPending: 0,
      });
    }
  });

  test('fees and sms come in the same response (null when a part fails)', async () => {
    await run(w, [
      {
        method: 'get',
        path: '/api/dashboard?date=2026-12-17',
        as: 'adminA',
        expect: 200,
        check: (b) => {
          expect(Object.keys(b.data).sort()).toEqual([
            'attendance',
            'attention',
            'fees',
            'overview',
            'sms',
          ]);
          expect(b.data.fees).toMatchObject({ today: expect.anything() });
          // parallel parts of one request must all run with the school's RLS context
          expect(b.data.sms).not.toBeNull();
        },
      },
      { method: 'get', path: '/api/dashboard?date=17-12-2026', as: 'adminA', expect: 400 },
    ]);
  });
});
