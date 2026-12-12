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
    await run(w, [
      ...denied('get', '/api/dashboard/overview'),
      ...denied('get', '/api/dashboard/attendance-summary'),
      ...denied('get', '/api/dashboard/attention'),
    ]);
  });

  test('overview counts only the host school', async () => {
    const { bodies } = await run(w, [
      { method: 'get', path: '/api/dashboard/overview', as: 'adminA', expect: 200 },
      { method: 'get', path: '/api/dashboard/overview', as: 'adminB', host: 'b', expect: 200 },
    ]);
    const [a, b] = bodies.map((x) => x.data);
    // each fixture school has one student, one teacher and one event
    for (const d of [a, b]) {
      expect(d.quickStats).toEqual({ students: 1, teachers: 1, events: 1 });
      expect(d).toMatchObject({ announcements: [], examSchedule: [] });
    }
    expect(a.events.map((e: any) => e.title)).toEqual(['Event a']);
    expect(b.events.map((e: any) => e.title)).toEqual(['Event b']);
  });

  test('attendance summary: windows 7/15/30 only', async () => {
    await run(w, [
      {
        method: 'get',
        path: '/api/dashboard/attendance-summary',
        as: 'adminA',
        expect: 200,
        check: (b) => {
          expect(b.data).toHaveLength(7);
          // every day says whether the school was closed; fixtures keep Friday and Saturday off
          for (const p of b.data) {
            const weekday = new Date(`${p.sort_date}T00:00:00Z`).getUTCDay();
            expect(p.off).toBe(weekday === 5 || weekday === 6 ? 'weekly' : null);
          }
        },
      },
      {
        method: 'get',
        path: '/api/dashboard/attendance-summary?days=15',
        as: 'adminA',
        expect: 200,
      },
      {
        method: 'get',
        path: '/api/dashboard/attendance-summary?days=30',
        as: 'adminA',
        expect: 200,
      },
      {
        method: 'get',
        path: '/api/dashboard/attendance-summary?days=9',
        as: 'adminA',
        expect: 400,
        check: (b) => expect(b.message).toMatch(/7, 15, 30/),
      },
      {
        method: 'get',
        path: '/api/dashboard/attendance-summary?days=abc',
        as: 'adminA',
        expect: 400,
      },
      {
        method: 'get',
        path: '/api/dashboard/attendance-summary?attendanceDays=7',
        as: 'adminA',
        expect: 400,
      },
    ]);
  });

  test('attention: today in Dhaka, own school only', async () => {
    const { bodies } = await run(w, [
      { method: 'get', path: '/api/dashboard/attention', as: 'adminA', expect: 200 },
      { method: 'get', path: '/api/dashboard/attention', as: 'adminB', host: 'b', expect: 200 },
    ]);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
    const thisYear = Number(today.slice(0, 4)) === FIXTURE_YEAR;
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const weeklyOff = weekday === 5 ? 'Friday' : weekday === 6 ? 'Saturday' : null;
    for (const { data } of bodies) {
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
});
