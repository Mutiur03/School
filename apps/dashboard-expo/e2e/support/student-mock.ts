// Throwaway: student API mocked with the "Student panel" mockup data.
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
export interface Opts {
  now?: string;
  fresh?: boolean;
  noDays?: boolean;
  off?: boolean;
  load?: 'loading' | 'error';
  markFail?: boolean;
  noResults?: boolean;
  noSheet?: boolean;
  failed?: boolean;
  wrongPassword?: boolean;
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
  const on = (re: RegExp, f: (r: Route) => unknown) =>
    page.route(re, (r) => (state.offline ? r.abort('internetdisconnected') : f(r)));
  await on(/\/api\//, (r) => {
    console.log('UNMOCKED', r.request().method(), r.request().url());
    return fail(r, 'Not found', 404);
  });
  await on(/\/api\/auth\/sessions\/refresh/, (r) =>
    ok(r, {
      accessToken: 'shots',
      user: { id: 7, role: 'student', name: 'Tanvir Ahmed', username: 'x', login_id: 1080207 },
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
        .slice(0, 2)
        .map((s) => ({ ip: '103.0.0.1', created_at: s.last_used_at, ...s })),
    ),
  );
  await on(/\/api\/auth\/sessions\/(b|c|others)$/, (r) => ok(r, null));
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
  const slow = (f: (r: Route) => unknown) => (r: Route) =>
    o.load === 'loading'
      ? new Promise<void>(() => {})
      : o.load === 'error'
        ? fail(r, 'Server error', 500)
        : f(r);
  await on(
    /\/api\/students\/me(\?|$)/,
    slow((r) => {
      const y = Number(new URL(r.request().url()).searchParams.get('year')) || 2026;
      return ok(r, {
        id: 7,
        name: 'Tanvir Ahmed',
        login_id: 1080207,
        image: null,
        class: y - 2018,
        section: y === 2025 ? 'B' : 'A',
        roll: y === 2025 ? 9 : 7,
        group: null,
        year: y,
        father_name: 'Kamal Ahmed',
        mother_name: 'Rehana Begum',
        father_phone: '01712-000000',
        mother_phone: null,
        village: 'Lalbagh',
        post_office: 'Lalbagh Post',
        upazila: 'Lalbagh',
        district: 'Dhaka',
        religion: 'Islam',
        dob: '2013-03-14T00:00:00.000Z',
        has_stipend: true,
        available: true,
        enrollments: (o.fresh ? [2026] : [2026, 2025, 2024]).map((year) => ({
          year,
          class: year - 2018,
        })),
      });
    }),
  );
  await on(/\/api\/students\/me\/password/, (r) =>
    o.wrongPassword ? fail(r, 'Current password is incorrect', 400) : ok(r, null),
  );
  // Missed days a month, so the year reads like the mockup.
  const missed = [1, 1, 1, 0, 2, 2, 1, 1, 2, 0, 1];
  const records: { id: number; date: string; status: string }[] = [];
  const pad = (n: number) => String(n).padStart(2, '0');
  for (let m = 1; m <= 12; m++)
    for (let d = 1, left = missed[m - 1] ?? 0; d <= new Date(2026, m, 0).getDate(); d++) {
      const wd = new Date(2026, m - 1, d).getDay();
      const iso = `2026-${pad(m)}-${pad(d)}`;
      if (wd > 4 || (m === 12 && (d > 22 || d === 16))) continue;
      const status =
        m === 12
          ? d === 8 || d === 14
            ? 'absent'
            : d === 20
              ? 'run-awayed'
              : 'present'
          : left-- > 0
            ? 'absent'
            : 'present';
      records.push({ id: m * 100 + d, date: iso, status });
    }
  await on(
    /\/api\/students\/me\/attendance/,
    slow((r) => {
      const days = o.noDays || o.fresh ? [] : records.filter((x) => !o.off || x.date < day);
      const n = (s: string) => days.filter((x) => x.status === s).length;
      return ok(r, {
        records: days,
        stats: {
          present: n('present'),
          absent: n('absent'),
          runAwayed: n('run-awayed'),
          total: days.length,
          attendanceRate: 93,
        },
      });
    }),
  );
  const exam = (
    id: number,
    name: string,
    y: number,
    result: string,
    end: string,
    visible = true,
  ) => ({
    id,
    exam_name: name,
    exam_year: y,
    levels: [6, 7, 8, 9],
    visible,
    start_date: end,
    end_date: end,
    result_date: result,
    is_year_end: name === 'Annual Exam',
  });
  await on(
    /\/api\/exams(\?|$)/,
    slow((r) =>
      ok(
        r,
        o.noResults || o.fresh
          ? [exam(5, 'Annual Exam', 2026, '2026-12-28', '2026-12-15', false)]
          : [
              exam(5, 'Annual Exam', 2026, '2026-12-28', '2026-12-15', false),
              exam(4, 'Half Yearly Exam', 2026, '2026-07-20', '2026-06-20'),
              exam(3, 'First Term Exam', 2026, '2026-05-12', '2026-04-20'),
              exam(2, 'Annual Exam', 2025, '2025-12-28', '2025-12-15'),
              exam(1, 'Half Yearly Exam', 2025, '2025-07-20', '2025-06-20'),
            ],
      ),
    ),
  );
  const row = (
    subject: string,
    marks: number,
    full_mark: number,
    grade: string,
    gp: string,
    highest: number | null,
    papers: unknown[] = [],
    assessment_type = 'exam',
  ) => ({ subject, assessment_type, full_mark, marks, grade, gp, highest, papers });
  const paper = (subject: string, marks: number, full_mark: number, highest: number) => ({
    subject,
    marks,
    full_mark,
    highest,
  });
  await on(/\/api\/marks\/students\/7\/exam/, (r) => {
    if (o.markFail) return fail(r, 'Server error', 500);
    if (o.noSheet) return fail(r, 'No marks', 404);
    const first = /First/.test(r.request().url());
    return ok(r, {
      breakdown: false,
      rows: [
        row('Bangla', 118, 150, 'A', '4.00', null, [
          paper('Bangla 1st Paper', 78, 100, 92),
          paper('Bangla 2nd Paper', 40, 50, 46),
        ]),
        row('English', 106, 150, 'A', '4.00', null, [
          paper('English 1st Paper', 70, 100, 90),
          paper('English 2nd Paper', 36, 50, 47),
        ]),
        o.failed
          ? row('Mathematics', 28, 100, 'F', '0.00', 99)
          : row('Mathematics', 84, 100, 'A+', '5.00', 99),
        row('Science', 81, 100, 'A+', '5.00', 95),
        row('Bangladesh and Global Studies', 76, 100, 'A', '4.00', 91),
        row('Religion', 88, 100, 'A+', '5.00', 96),
        row('ICT', 42, 50, 'A+', '5.00', 49),
        row('Agriculture', 80, 100, 'A+', '5.00', 94),
        row('Physical Education', 45, 50, 'A+', '5.00', 48, [], 'continuous'),
        row('Arts and Crafts', 44, 50, 'A+', '5.00', 49, [], 'continuous'),
      ],
      total: 675,
      grand_total: first ? 731 : 764,
      class_highest_total: 768,
      class_highest_grand_total: 871,
      gpa: o.failed ? '0.00' : first ? '4.25' : '4.63',
      fail_count: o.failed ? 1 : 0,
      is_failed: !!o.failed,
    });
  });
  const sr = (subject: string, a: number, b: number, grade: string, gp: string, hi: number) => ({
    subject,
    marks: [a, b, a + b],
    fullMark: 200,
    passMark: 66,
    grade,
    gp,
    highestMark: hi,
    papers: [],
  });
  await on(/\/api\/marks\/students\/7\/session/, (r) =>
    ok(r, {
      student: { name: 'Tanvir Ahmed', class: 7, section: 'B', roll: 9, year: 2025 },
      previous_exam_name: 'Half Yearly Exam',
      year_end_exam_name: 'Annual Exam',
      split: true,
      examRows: [
        sr('Bangla', 72, 76, 'A', '4.00', 178),
        sr('English', 66, 71, 'A-', '3.50', 181),
        sr('Mathematics', 81, 87, 'A+', '5.00', 195),
        sr('Science', 78, 83, 'A+', '5.00', 189),
        sr('Bangladesh and Global Studies', 70, 75, 'A', '4.00', 180),
        sr('Religion', 84, 86, 'A+', '5.00', 191),
      ],
      continuousRows: [],
      totals: [451, 478, 929],
      totalFull: 1200,
      grandFull: 1200,
      class_highest_total: 1094,
      grand_total: 929,
      class_highest_grand_total: 1094,
      gpa: 4.42,
      is_failed: false,
      result: 'Passed',
      fail_count: 0,
      position: 5,
    }),
  );
  await on(/\/api\/marks\/students\/7(\?|$)/, (r) =>
    ok(r, [
      { subject: 'Bangla', marks: 118 },
      { subject: 'English', marks: 106 },
    ]),
  );
  await on(/\/api\/marksheets\/students/, (r) => fail(r, 'x', 500));
  await on(/\/api\/holidays/, (r) =>
    ok(r, [
      { id: 2, title: 'Victory Day', start_date: '2026-12-16', end_date: '2026-12-16' },
      { id: 1, title: 'Christmas Day', start_date: '2026-12-25', end_date: '2026-12-25' },
    ]),
  );
  await on(/\/api\/events/, (r) =>
    ok(r, [{ id: 1, title: 'Prize giving', date: '2026-12-31', location: 'School hall' }]),
  );
  await on(/\/api\/notices/, (r) =>
    ok(r, [
      { id: 3, title: 'Annual Exam results on Monday', body: 'x', created_at: `${day}T02:00:00Z` },
      {
        id: 2,
        title: 'Winter uniform from 1 January',
        body: 'x',
        created_at: '2026-12-18T02:00:00Z',
      },
      {
        id: 1,
        title: 'School closed on Christmas Day',
        body: 'x',
        created_at: '2026-12-15T02:00:00Z',
      },
    ]),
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
