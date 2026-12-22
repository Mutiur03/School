// Throwaway: school admin API mocked with the "Registration and admission redesign" sample data.
import type { Page, Route } from '@playwright/test';

export type Mode = 'ok' | 'loading' | 'error' | 'empty';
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
const FACE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="88"><rect width="80" height="88" fill="#dbe3ee"/><circle cx="40" cy="42" r="18" fill="#94a3b8"/><ellipse cx="40" cy="92" rx="32" ry="28" fill="#64748b"/></svg>';

const PEOPLE: [string, string][] = [
  ['Nafis Rahman', 'নাফিস রহমান'],
  ['Tasnim Alam', 'তাসনিম আলম'],
  ['Sadia Islam', 'সাদিয়া ইসলাম'],
  ['Arif Hossain', 'আরিফ হোসেন'],
  ['Mim Akter', 'মীম আক্তার'],
  ['Rafi Uddin', 'রাফি উদ্দিন'],
  ['Jarin Tasnim', 'জারিন তাসনিম'],
  ['Sakib Khan', 'সাকিব খান'],
];
const SAVED = [
  '2026-12-20T04:12:00Z',
  '2026-12-20T03:48:00Z',
  '2026-12-20T03:30:00Z',
  '2026-12-19T12:05:00Z',
  '2026-12-19T10:41:00Z',
  '2026-12-19T09:22:00Z',
  '2026-12-19T06:10:00Z',
  '2026-12-18T14:54:00Z',
];
const person = (i: number) => ({
  id: String(i + 1),
  status: i === 2 || i === 5 ? 'pending' : 'approved',
  student_name_en: PEOPLE[i]![0],
  student_name_bn: PEOPLE[i]![1],
  created_at: SAVED[i],
  photo_path: i === 7 ? null : `p/${i}.svg`,
  birth_date: '04/06/2014',
  birth_reg_no: '20142692518004321',
  religion: 'Islam',
  blood_group: 'B+',
  father_name_en: 'Shafiqul Islam',
  father_name_bn: 'শফিকুল ইসলাম',
  father_phone: '01711000003',
  mother_name_en: 'Rehana Begum',
  mother_name_bn: 'রেহানা বেগম',
  mother_phone: '01811000004',
  permanent_village_road: '5 Nawabganj Road',
  permanent_post_office: 'Lalbagh',
  permanent_post_code: '1211',
  permanent_district: 'Dhaka',
  present_village_road: '5 Nawabganj Road',
  present_post_office: 'Lalbagh',
  present_post_code: '1211',
  present_district: 'Dhaka',
  prev_school_name: 'Azimpur Govt. Primary School',
  section_in_prev_school: 'B',
  roll_in_prev_school: '12',
  prev_school_passing_year: '2026',
});
const CLS = ['Six', 'Six', 'Seven', 'Six', 'Eight', 'Seven', 'Six', 'Eight'];
const LIST = [
  'Merit list',
  'Merit list',
  'Merit list',
  'Waiting list',
  'Merit list',
  'Merit list',
  'Merit list',
  'Merit list',
];
const SERIAL = [42, 17, 8, 3, 5, 21, 30, 11];
const UID = [
  'ABCD2042',
  'ABCD2017',
  'ABCD3008',
  'ABCD2103',
  'ABCD4005',
  'ABCD3021',
  'ABCD2030',
  'ABCD4011',
];
const FORMS = PEOPLE.map((_, i) => ({
  ...person(i),
  admission_class: CLS[i],
  list_type: LIST[i],
  serial_no: String(SERIAL[i]),
  admission_user_id: UID[i],
  admission_year: 2027,
  qouta: '(GEN)',
}));
const SEC = ['B', 'A', 'C', 'A', 'B', 'C', 'A', 'B'];
const ROLL = [17, 4, 8, 22, 5, 21, 30, 9];
const GROUP = [
  'Science',
  'Science',
  'Humanities',
  'Business Studies',
  'Science',
  'Humanities',
  'Science',
  'Science',
];
const REGS = PEOPLE.map((_, i) => ({
  ...person(i),
  section: SEC[i],
  roll: String(ROLL[i]),
  group_class_nine: GROUP[i],
  main_subject: 'Geography, 110',
  fourth_subject: 'Agriculture, 134',
  jsc_reg_no: '2612345678',
  jsc_roll_no: '104233',
  jsc_passing_year: '2026',
  nearby_nine_student_info: 'Rakib Hossain, B-9',
  nearby_student_info: 'Rakib Hossain, B-9',
}));

export async function mock(page: Page, mode: Mode, closed: boolean, noSections = false) {
  await page.addInitScript(() => {
    const Real = Date;
    const off = Real.parse('2026-12-22T16:00:00+06:00') - Real.now();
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
  });
  await page.route(/cdn\.local/, (r) =>
    r.fulfill({ status: 200, contentType: 'image/svg+xml', body: FACE }),
  );
  await page.route(/\/api\//, (r) => fail(r, 'Not found', 404));
  await page.route(/\/api\/auth\/sessions\/refresh/, (r) =>
    ok(r, {
      accessToken: 'shots',
      user: { id: 1, role: 'admin', name: 'Mutiur Rahman', username: 'admin' },
    }),
  );
  await page.route(/\/api\/school(\?|$)/, (r) =>
    ok(r, {
      id: 1,
      name: 'Lalbagh Model High School',
      shortName: 'LMHS',
      nameBn: null,
      logo: null,
      headerLogo: null,
      subdomain: null,
      customDomain: null,
      district: 'Dhaka',
      upazila: 'Lalbagh',
      weeklyOffDays: [5, 6],
      classes: [
        { class: 6, sections: noSections ? [] : ['A', 'B', 'C'] },
        { class: 7, sections: ['A', 'B'] },
        { class: 8, sections: ['A', 'B', 'C'] },
        { class: 9, sections: ['A', 'B', 'C'] },
        { class: 10, sections: ['A', 'B'] },
      ],
    }),
  );
  await page.route(/\/api\/admission-settings(\?|$)/, (r) =>
    ok(r, {
      id: 1,
      admission_year: 2027,
      admission_open: !closed,
      class_list: 'Six, Seven, Eight',
      class_settings: {
        '6': {
          user_id: Array.from({ length: 120 }, (_, i) => `ABCD${2001 + i}`).join(', '),
          list_type: 'Merit list, Waiting list',
          serial_no: '1-120',
        },
        '7': {
          user_id: Array.from({ length: 40 }, (_, i) => `ABCD${3001 + i}`).join(', '),
          list_type: 'Merit list',
          serial_no: '1-40',
        },
        '8': {
          user_id: Array.from({ length: 25 }, (_, i) => `ABCD${4001 + i}`).join(', '),
          list_type: closed ? '' : 'Merit list',
          serial_no: '1-25',
        },
      },
      instruction: 'Bring the printed form to the office.',
      ingikar: 'আমি অঙ্গীকার করছি যে সকল তথ্য সঠিক।',
      preview_url: 'https://cdn.local/admission-notice-2027.pdf',
    }),
  );
  await page.route(/\/api\/registration-settings\//, (r) => {
    const nine = /class-9/.test(r.request().url());
    const next = /ssc_year=2030/.test(r.request().url());
    if (noSections) {
      return ok(r, {
        id: 1,
        class6_year: 2027,
        reg_open: true,
        sections: { '': { rolls: '01-120', instruction: '' } },
        attachment_instruction: 'Birth certificate copy, primary certificate copy, 2 photos',
        classmates_source: 'custom',
        classmates: 'আব্দুল করিম, রহিম উদ্দিন, সালমা খাতুন',
        notice: 'n/class-6-notice-2027.pdf',
      });
    }
    if (next) {
      return ok(r, {
        id: 0,
        ssc_year: 2030,
        reg_open: false,
        sections: { A: { rolls: '01-50' }, B: { rolls: '01-48' } },
        classmates_source: 'default',
        classmates: '',
        notice: null,
      });
    }
    return ok(r, {
      id: 1,
      class6_year: 2027,
      class8_year: 2027,
      jse_year: 2027,
      ssc_year: 2029,
      reg_open: !closed,
      sections: {
        A: { rolls: '01-50', instruction: nine ? 'Morning shift: give the form to Mr. Karim' : '' },
        B: { rolls: '01-48', instruction: '' },
        C: { rolls: '01-45', instruction: '' },
      },
      attachment_instruction: 'Birth certificate copy, JSC registration card copy, 2 photos',
      classmates_source: 'default',
      classmates: Array.from({ length: 143 }, (_, i) => `Student ${i + 1}/A-${i + 1}`).join('\n'),
      notice: 'n/ssc-2029-notice.pdf',
    });
  });
  await page.route(/\/api\/admission-results(\?|$)/, (r) =>
    mode === 'loading'
      ? new Promise<void>(() => {})
      : ok(r, [
          {
            id: 1,
            class_name: '6',
            admission_year: 2027,
            merit_list: 'r/a.pdf',
            waiting_list_1: 'r/b.pdf',
            waiting_list_2: null,
            created_at: '2026-12-20T04:00:00Z',
          },
          {
            id: 2,
            class_name: '7',
            admission_year: 2027,
            merit_list: 'r/a.pdf',
            waiting_list_1: null,
            waiting_list_2: null,
            created_at: '2026-12-20T04:00:00Z',
          },
        ]),
  );
  await page.route(/\/api\/admission-results\/upload-urls/, (r) =>
    ok(r, [
      {
        type: 'waiting_list_1',
        success: true,
        mode: 'multipart',
        key: 'k',
        uploadId: 'u',
        chunkSize: 10 * 1024 * 1024,
      },
    ]),
  );
  await page.route(/\/multipart\/part-urls/, (r) => {
    const n = (r.request().postDataJSON() as { partNumber: number }).partNumber;
    return n > 3 ? new Promise<void>(() => {}) : ok(r, { url: `https://r2.test/part-${n}` });
  });
  await page.route(/r2\.test/, (r) =>
    r.fulfill({
      status: 200,
      headers: {
        etag: '"e"',
        'access-control-allow-origin': '*',
        'access-control-expose-headers': 'etag',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*',
      },
    }),
  );
  const list = (
    re: RegExp,
    all: { status: string; student_name_en: string }[],
    total: number,
    waiting: number,
  ) =>
    page.route(re, (r) => {
      if (r.request().method() !== 'GET') return ok(r, {});
      if (mode === 'loading') return new Promise<void>(() => {});
      if (mode === 'error') return fail(r, "The server didn't answer.", 500);
      const p = new URL(r.request().url()).searchParams;
      const search = (p.get('search') ?? '').toLowerCase();
      const status = p.get('status') ?? 'all';
      const found =
        mode === 'empty'
          ? []
          : all.filter(
              (x) =>
                x.student_name_en.toLowerCase().includes(search) &&
                (status === 'all' || x.status === status),
            );
      const whole = !search && mode !== 'empty';
      const n = whole
        ? status === 'pending'
          ? waiting
          : status === 'approved'
            ? total - waiting
            : total
        : found.length;
      return ok(r, {
        data: found,
        meta: {
          total: n,
          pending: whole ? waiting : found.filter((x) => x.status === 'pending').length,
          approved: whole ? total - waiting : found.filter((x) => x.status !== 'pending').length,
          page: 1,
          limit: 50,
          totalPages: Math.ceil(n / 50),
        },
      });
    });
  await list(/\/api\/admission-forms\?/, FORMS, 214, 9);
  await list(/\/api\/registrations\/class-9\?/, REGS, 136, 6);
  await list(/\/api\/registrations\/(class-6|class-8|junior-scholarship)\?/, REGS, 118, 6);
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
  mode: Mode = 'ok',
  closed = false,
  noSections = false,
) {
  await page.setViewportSize(size);
  await mock(page, mode, closed, noSections);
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
