import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createApiClient } from './client';
import {
  createDashboardApi,
  DASHBOARD_PATHS,
  latestAttendance,
  parseAttendanceSeries,
  parseDashboard,
  parseDashboardAttention,
  parseDashboardOverview,
  sortExams,
} from './dashboard';
import { ApiError } from './errors';

const overviewBody = {
  quickStats: { students: 412, teachers: 23, events: 2 },
  announcements: [
    {
      id: 5,
      title: 'Exam routine',
      content: 'No details available',
      date: '2026-10-10T00:00:00.000Z',
      url: 'notices/a.pdf',
    },
    { id: 6, title: 'Holiday', date: '2026-10-01', url: null },
  ],
  events: [{ id: 1, title: 'Science fair', date: '2026-10-28', location: '' }],
  examSchedule: [
    { name: 'Done', start_date: '2026-01-01', end_date: '2026-01-05' },
    { name: 'Later', start_date: '2026-12-01', end_date: '2026-12-05' },
    { name: 'Now', start_date: '2026-10-10', end_date: '2026-10-25' },
  ],
};

const attentionBody = {
  date: '2026-12-12',
  holiday: null,
  attendance: { classes: 4, marked: 3, missing: [{ level: 7, section: 'B' }, 'junk'] },
  galleryPending: 2,
};

describe('dashboard api', () => {
  it('maps the overview, tolerating nulls and empty strings', () => {
    const o = parseDashboardOverview(overviewBody);
    assert.deepEqual(o.quickStats, { students: 412, teachers: 23, events: 2 });
    assert.equal(o.announcements[0]!.url, 'notices/a.pdf');
    assert.equal(o.announcements[1]!.url, null);
    assert.equal(o.events[0]!.location, null);
    assert.equal(o.examSchedule.length, 3);
  });
  it('defaults missing lists to empty and rejects a missing quickStats', () => {
    const o = parseDashboardOverview({ quickStats: {} });
    assert.deepEqual(o.quickStats, { students: 0, teachers: 0, events: 0 });
    assert.deepEqual(o.events, []);
    assert.throws(() => parseDashboardOverview({}), ApiError);
    assert.throws(() => parseDashboardOverview(null), ApiError);
  });
  it('maps the attendance series and rejects non-arrays', () => {
    const s = parseAttendanceSeries([
      { name: '18 Oct', present: 9, absent: 1, sort_date: '2026-10-18' },
    ]);
    assert.deepEqual(s[0], {
      name: '18 Oct',
      present: 9,
      absent: 1,
      run_awayed: 0,
      sort_date: '2026-10-18',
      off: null,
    });
    const off = parseAttendanceSeries([
      { sort_date: '2026-10-16', off: 'weekly' },
      { sort_date: '2026-10-17', off: 'holiday' },
      { sort_date: '2026-10-19', off: 'nonsense' },
    ]);
    assert.deepEqual(
      off.map((p) => p.off),
      ['weekly', 'holiday', null],
    );
    assert.throws(() => parseAttendanceSeries({}), ApiError);
  });
  it('orders exams Ongoing, Upcoming, Completed', () => {
    const now = new Date('2026-10-19T00:00:00Z');
    const sorted = sortExams(parseDashboardOverview(overviewBody).examSchedule, now);
    assert.deepEqual(
      sorted.map((e) => [e.name, e.status]),
      [
        ['Now', 'Ongoing'],
        ['Later', 'Upcoming'],
        ['Done', 'Completed'],
      ],
    );
  });
  it('computes the latest attendance rate like the web KPI', () => {
    assert.equal(latestAttendance([]), null);
    const r = latestAttendance(
      parseAttendanceSeries([
        { name: 'a', present: 1, absent: 1, run_awayed: 0 },
        { name: 'b', present: 3, absent: 1, run_awayed: 0 },
      ]),
    )!;
    assert.equal(r.rate, 75);
    assert.equal(r.total, 4);
    assert.equal(r.latest.name, 'b');
    assert.equal(latestAttendance(parseAttendanceSeries([{ name: 'z' }]))!.rate, null);
  });
  it('loads the whole home from one request with days and date; no school id', async () => {
    const urls: string[] = [];
    const api = createDashboardApi(
      createApiClient({
        baseUrl: 'https://s.test',
        fetch: (async (url: RequestInfo | URL) => {
          urls.push(String(url));
          const data = {
            overview: overviewBody,
            attendance: [],
            attention: attentionBody,
            fees: { today: 0, month: 0, year: 0, last_7_days: [], latest: [] },
            sms: { estimatedSms: 120, message: 'ok', selfHosted: false },
          };
          return new Response(JSON.stringify({ success: true, data }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }) as typeof fetch,
      }),
    );
    const home = await api.get(15, '2026-12-17');
    assert.equal(home.overview.quickStats.students, 412);
    assert.deepEqual(home.attendance, []);
    assert.equal(home.attention?.attendance.missing.length, 1);
    assert.equal(home.fees?.today, 0);
    assert.equal(home.sms?.estimatedSms, 120);
    assert.equal(urls.length, 1);
    const u = new URL(urls[0]!);
    assert.equal(u.pathname, DASHBOARD_PATHS.all);
    assert.equal(u.pathname, '/api/dashboard');
    assert.equal(u.searchParams.get('days'), '15');
    assert.equal(u.searchParams.get('date'), '2026-12-17');
    assert.equal(u.searchParams.has('school_id'), false);
  });

  it('a part the server could not build (null) or that is malformed comes back null', () => {
    const home = parseDashboard({
      overview: overviewBody,
      attendance: [],
      attention: null,
      fees: 'junk',
      sms: undefined,
    });
    assert.equal(home.attention, null);
    assert.equal(home.fees, null);
    assert.equal(home.sms, null);
    assert.equal(home.overview.quickStats.teachers, 23);
  });

  it('needs the overview and the attendance series', () => {
    assert.throws(() => parseDashboard(null), ApiError);
    assert.throws(() => parseDashboard({ attendance: [] }), ApiError);
    assert.throws(() => parseDashboard({ overview: overviewBody }), ApiError);
  });

  it('maps the attention payload and rejects one without attendance', () => {
    assert.deepEqual(parseDashboardAttention(attentionBody), {
      date: '2026-12-12',
      holiday: null,
      weeklyOff: null,
      attendance: { classes: 4, marked: 3, missing: [{ level: 7, section: 'B' }] },
      galleryPending: 2,
    });
    assert.equal(
      parseDashboardAttention({ ...attentionBody, weeklyOff: 'Saturday' }).weeklyOff,
      'Saturday',
    );
    assert.equal(
      parseDashboardAttention({ ...attentionBody, holiday: 'Victory Day' }).holiday,
      'Victory Day',
    );
    assert.throws(() => parseDashboardAttention({ date: '2026-12-12' }), ApiError);
  });
});
