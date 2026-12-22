// Throwaway: teacher API mocked with the "Teacher panel" mockup data.
import type { Page, Route } from '@playwright/test';

const ok = (r: Route, data: unknown) =>
  r.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data }),
  });
const fail = (r: Route, message: string, status = 400) =>
  r.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ success: false, message }),
  });
const NAMES =
  'Tanvir Ahmed,Nusrat Jahan,Rakib Hasan,Sumaiya Akter,Fahim Islam,Mim Khatun,Sakib Mia,Tania Sultana,Arif Hossain,Jannat Ara,Nayeem Uddin,Ritu Moni,Shuvo Das,Farzana Yasmin,Imran Khan'.split(
    ',',
  );

export interface Opts {
  now?: string;
  role?: 'teacher' | 'admin' | 'student';
  taken?: boolean;
  classes?: 'none' | 'one';
  load?: 'loading' | 'error';
  holiday?: boolean;
  noPhoto?: boolean;
  oneDevice?: boolean;
}
export const state = { offline: false };

export async function mock(page: Page, o: Opts) {
  state.offline = false;
  await page.addInitScript((iso) => {
    const Real = Date;
    const off = Real.parse(iso) - Real.now();
    class Shifted extends Real {
      constructor(...a: unknown[]) {
        if (a.length === 0) super(Real.now() + off);
        else super(...(a as [number]));
      }
      static override now() {
        return Real.now() + off;
      }
    }
    (window as unknown as { Date: unknown }).Date = Shifted;
  }, o.now ?? '2026-12-22T08:40:00+06:00');
  const day = (o.now ?? '2026-12-22').slice(0, 10);
  const levels =
    o.classes === 'none'
      ? []
      : [
          { id: 1, class_name: 8, section: 'A', year: 2026 },
          ...(o.classes === 'one' ? [] : [{ id: 2, class_name: 9, section: 'Science', year: 2026 }]),
        ];
  const on = (re: RegExp, f: (r: Route) => unknown) =>
    page.route(re, (r) => (state.offline ? r.abort('internetdisconnected') : f(r)));
  await on(/\/api\//, (r) => {
    console.log('UNMOCKED', r.request().method(), r.request().url());
    return fail(r, 'Not found', 404);
  });
  const role = o.role ?? 'teacher';
  await on(/\/api\/auth\/sessions\/refresh/, (r) =>
    ok(r, {
      accessToken: 'shots',
      user:
        role === 'teacher'
          ? {
              id: 7,
              role,
              name: 'Nasrin Akter',
              email: 'nasrin.akter@example.com',
              phone: '01712-000000',
              designation: 'Assistant Teacher, Mathematics',
              address: 'Lalbagh, Dhaka 1211',
              image: null,
              signature: o.noPhoto ? null : 'sig.png',
              levels,
            }
          : { id: 1, role, name: role === 'admin' ? 'Mutiur Rahman' : 'Tanvir Ahmed', username: 'x' },
    }),
  );
  await on(/\/api\/auth\/sessions(\?|$)/, (r) =>
    ok(
      r,
      [
        {
          id: 'a',
          device: { name: 'Samsung Galaxy A15', type: 'mobile' },
          location: 'Dhaka',
          last_used_at: `${day}T08:40:00+06:00`,
          client: 'native',
          current: true,
        },
        {
          id: 'b',
          device: { browser: 'Chrome', os: 'Windows' },
          location: 'Dhaka',
          last_used_at: `${day}T06:30:00+06:00`,
          client: 'web',
          current: false,
        },
        {
          id: 'c',
          device: { browser: 'Firefox', os: 'Windows' },
          location: 'Chattogram',
          last_used_at: '2026-12-10T06:30:00+06:00',
          client: 'web',
          current: false,
        },
      ]
        .slice(0, o.oneDevice ? 1 : 3)
        .map((s) => ({ ip: '103.0.0.1', created_at: s.last_used_at, ...s })),
    ),
  );
  await on(/\/api\/auth\/sessions\/(b|c|others)$/, (r) => ok(r, null));
  await on(/\/api\/teachers\/me\/password/, (r) => ok(r, null));
  await on(/\/api\/school(\?|$)/, (r) =>
    ok(r, {
      id: 1,
      name: 'Lalbagh Model High School',
      shortName: 'Lalbagh Model',
      nameBn: null,
      logo: null,
      headerLogo: null,
      subdomain: null,
      customDomain: null,
      district: 'Dhaka',
      upazila: 'Lalbagh',
      weeklyOffDays: [5, 6],
      classes: [
        { class: 6, sections: ['A', 'B', 'C'] },
        { class: 7, sections: ['A', 'B'] },
        { class: 8, sections: ['A', 'B'] },
        { class: 9, sections: ['Science', 'Humanities'] },
        { class: 10, sections: ['Science', 'Humanities'] },
      ],
    }),
  );
  await on(/\/api\/school\/subscription-access/, (r) =>
    ok(r, { status: 'active', access_state: 'active', is_locked: false, grace_days_remaining: 0 }),
  );
  await on(/\/api\/notifications/, (r) => ok(r, { items: [], unread: 0 }));
  await on(/\/api\/attendance\/today/, (r) => {
    if (o.load === 'loading') return new Promise<void>(() => {});
    if (o.load === 'error') return fail(r, 'Server error', 500);
    return ok(r, {
      date: day,
      classes: [
        { level: 8, section: 'A', done: !!o.taken },
        { level: 9, section: 'Science', done: !o.holiday },
        { level: 6, section: 'A', done: true },
      ],
    });
  });
  await on(/\/api\/attendance\/stats/, (r) =>
    ok(
      r,
      /level=8/.test(r.request().url())
        ? {
            present: 38,
            absent: 3,
            runAwayed: 1,
            sms: { successful: 4, failed: 0, pending: 0 },
          }
        : { present: 38, absent: 2, runAwayed: 0, sms: { successful: 2, failed: 0, pending: 0 } },
    ),
  );
  await on(/\/api\/attendance(\?|$)/, (r) => ok(r, []));
  await on(/\/api\/exams(\?|$)/, (r) =>
    ok(r, [
      {
        id: 3,
        exam_name: 'Annual Exam',
        exam_year: 2026,
        levels: [6, 7, 8, 9],
        visible: false,
        start_date: '2026-12-01',
        end_date: '2026-12-15',
        result_date: '2026-12-28',
      },
      {
        id: 2,
        exam_name: 'Half Yearly',
        exam_year: 2026,
        levels: [6, 7, 8, 9],
        visible: true,
        start_date: '2026-06-01',
        end_date: '2026-06-15',
        result_date: '2026-06-28',
      },
    ]),
  );
  const subs = (cls: number) =>
    'Bangla,English,Mathematics,Science,ICT,Religion,Bangladesh Studies,Agriculture,Arts'
      .split(',')
      .map((name, i) => ({
        id: cls * 100 + i,
        name,
        class: cls,
        year: 2026,
        full_mark: 100,
        pass_mark: 33,
        subject_type: 'single',
        marking_scheme: 'TOTAL',
        priority: i,
      }));
  await on(/\/api\/subjects(\?|$)/, (r) => ok(r, [...subs(8), ...subs(9)]));
  const roster = (cls: number) =>
    Array.from({ length: cls === 8 ? 42 : 40 }, (_, i) => ({
      student_id: cls * 1000 + i,
      name: NAMES[i % NAMES.length],
      roll: i + 1,
      class: cls,
      section: cls === 8 ? 'A' : 'Science',
      group: null,
    }));
  const clsOf = (r: Route) => Number(new URL(r.request().url()).searchParams.get('class'));
  await on(/\/api\/marks\/roster/, (r) => ok(r, roster(clsOf(r))));
  await on(/\/api\/marks\?/, (r) => {
    const cls = clsOf(r);
    const n = cls === 8 && !o.taken ? 6 : 9;
    return ok(
      r,
      roster(cls).map((s) => ({
        ...s,
        marks: subs(cls)
          .slice(0, n)
          .map((x) => ({ subject_id: x.id, subject: x.name, marks: 60, priority: 0 })),
      })),
    );
  });
  await on(/\/api\/marksheets\/classes/, (r) => fail(r, 'no', 500));
  await on(/\/api\/holidays/, (r) =>
    ok(r, [
      { id: 1, title: 'Christmas Day', start_date: '2026-12-25', end_date: '2026-12-25' },
    ]),
  );
  await on(/\/api\/events/, (r) =>
    ok(r, [{ id: 1, title: 'Prize giving', date: '2026-12-31', location: 'School hall' }]),
  );
  await on(/\/api\/notices/, (r) =>
    ok(r, [
      { id: 3, title: 'Marks due by Saturday', body: 'x', created_at: `${day}T02:00:00Z` },
      { id: 2, title: 'Staff meeting at 2 PM', body: 'x', created_at: `${day}T01:00:00Z` },
      { id: 1, title: 'Winter uniform from 1 January', body: 'x', created_at: '2026-12-18T02:00:00Z' },
    ]),
  );
  await page.addInitScript(() => {
    // The oldest notice was read before.
    for (const k of ['notices-read-teacher'])
      for (const p of Object.keys(localStorage)) if (p.endsWith(k)) localStorage.removeItem(p);
  });
  const counts = [
    [6, 'A', 45],
    [7, 'A', 44],
    [8, 'A', 42],
    [8, 'B', 41],
    [9, 'Science', 40],
    [9, 'Humanities', 38],
  ].map(([c, section, count]) => ({ class: c, section, count }));
  await on(/\/api\/students(\?|$)/, (r) => {
    const u = new URL(r.request().url()).searchParams;
    console.log('STUDENTS', u.toString());
    const all = !/8|9/.test(u.get('levels') ?? u.get('level') ?? '');
    return ok(r, {
      data: Array.from({ length: 15 }, (_, i) => ({
        id: i + 1,
        name: NAMES[i],
        roll: i + 1,
        class: 8,
        section: 'A',
        enrollment_id: i,
        year: 2026,
        login_id: 260800 + i,
        available: true,
        father_name: 'Abdul Karim',
        father_phone: '01711000000',
      })),
      meta: {
        total: 250,
        filtered: all ? 250 : 42,
        page: 1,
        limit: 50,
        totalPages: 1,
        classCounts: counts,
        groupCounts: counts,
      },
    });
  });
  // A small signature drawing.
  await page.route(/cdn\.local\/.*sig\.png/, (r) =>
    r.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 72" width="150" height="72"><path d="M45 40c9-15 15-27 18-25s-9 27-4 28 12-18 15-18-4 15 0 15 9-12 12-12-3 12 1 12 9-10 16-15M48 56c18-4 36-4 57-2" fill="none" stroke="#1e293b" stroke-width="2.4" stroke-linecap="round"/></svg>',
    }),
  );
}

export const LAPTOP = { width: 1440, height: 900 };
export const TABLET = { width: 834, height: 1112 };
export const PHONE = { width: 390, height: 844 };
export const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(700);
  await page
    .screenshot({ path: `test-results/shots/${name}.png`, timeout: 15_000 })
    .catch((e) => console.log('SHOTFAIL', name, String(e).slice(0, 200)));
};
export const t = (p: Promise<unknown>) =>
  p.catch((e) => console.log('STEPFAIL', String(e).slice(0, 300)));
export async function open(
  page: Page,
  path: string,
  size: { width: number; height: number },
  o: Opts = {},
) {
  await page.setViewportSize(size);
  await mock(page, o);
  page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 300)));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300));
  });
  await page.goto(path);
  await page
    .getByTestId('navbar')
    .first()
    .waitFor({ timeout: 45_000 })
    .catch(() => console.log('NONAV', path));
  await page.waitForTimeout(1500);
}
