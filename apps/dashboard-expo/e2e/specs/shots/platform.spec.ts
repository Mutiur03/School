// Throwaway: screenshots of each super admin mockup screen, with the platform API mocked.
import { test, type Page, type Route } from '@playwright/test';

const DIR = 'test-results/shots';
test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 8_000 });
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(900);
  await page
    .screenshot({ path: `${DIR}/${name}.png`, timeout: 15_000 })
    .catch((e) => console.log('SHOTFAIL', name, String(e).slice(0, 200)));
};
const t = (p: Promise<unknown>) => p.catch((e) => console.log('STEPFAIL', String(e).slice(0, 200)));
const ok = (r: Route, data: unknown) =>
  r.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data }),
  });

const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
type Plan = [string | null, number | null, number | null];
const S: [string, string, string | null, string | null, Plan][] = [
  ['Lalbagh Model High School', 'LMHS', 'lmhs.edu.bd', 'lmhs', ['active', null, 193]],
  ['Azimpur Girls School', 'AGS', 'ags.edu.bd', 'ags', ['trialing', 6, null]],
  ['Bakshibazar Ideal School', 'BIS', null, 'bis', ['past_due', null, -17]],
  ['Chawkbazar Govt. High School', 'CGHS', 'cghs.edu.bd', 'cghs', ['active', null, 12]],
  ['Dhanmondi Residential School', 'DRS', null, 'drs', ['trialing', 45, null]],
  ['Hazaribagh Pilot School', 'HPS', null, 'hps', ['expired', -9, null]],
  ['Kamrangirchar High School', 'KHS', 'khs.edu.bd', 'khs', ['active', null, 238]],
  ['Motijheel Model School', 'MMS', 'mms.edu.bd', 'mms', ['active', null, 73]],
  ['Nawabpur Collegiate School', 'NCS', null, 'ncs', ['trialing', 30, null]],
  ['Sadarghat Ideal Academy', 'SIA', null, 'sia', ['active', null, 264]],
];
const SCHOOLS = S.map(([name, shortName, customDomain, subdomain, [status, trial, end]], i) => ({
  id: i + 1,
  name,
  shortName,
  nameBn: null,
  eiin: String(108450 + i),
  logo: '',
  bannerUrls: [],
  district: 'Dhaka',
  upazila: 'Lalbagh',
  phone: '01712345678',
  email: `info@${subdomain}.edu.bd`,
  subdomain,
  customDomain,
  descriptions: { main: '', sub: '' },
  academicProfile: {},
  subscription: status
    ? {
        status,
        trial_ends_at: trial === null ? null : at(trial),
        current_period_ends_at: end === null ? null : at(end),
      }
    : null,
}));
const SMS = {
  system: { estimated_sms: 18450, message: null },
  schools: SCHOOLS.map((s, i) => ({
    school_id: s.id,
    school_name: s.name,
    logo: null,
    configured: i !== 4,
    self_hosted: i === 2 || i === 7,
    is_active: true,
    service_type: 'onecode',
    sender_id: i === 4 ? null : s.shortName,
    estimated_sms: i === 2 || i === 7 || i === 4 ? null : i === 3 ? 150 : 1200 + i * 310,
    balance_message: null,
  })),
};
const TOPUPS = [
  {
    id: 1,
    amount: 2000,
    note: 'Results SMS next week',
    status: 'pending',
    created_at: at(-1),
    school: { id: 1, name: SCHOOLS[0]!.name, logo: null, sms_balance: 3120, self_hosted: false },
  },
  {
    id: 2,
    amount: 1000,
    note: null,
    status: 'pending',
    created_at: at(-2),
    school: { id: 9, name: SCHOOLS[8]!.name, logo: null, sms_balance: 900, self_hosted: false },
  },
];

type Mode = 'ok' | 'loading' | 'error' | 'empty';
async function mock(page: Page, mode: Mode = 'ok') {
  await page.route(/\/api\//, (r) =>
    r.fulfill({
      status: 404,
      contentType: 'application/json',
      body: '{"success":false,"message":"Not found"}',
    }),
  );
  await page.route(/\/api\/auth\/sessions\/refresh/, (r) =>
    ok(r, {
      accessToken: 'shots',
      user: { id: 1, role: 'super_admin', name: 'Mutiur Rahman', email: 'admin@example.com' },
    }),
  );
  await page.route(/\/api\/platform\/schools(\?|$)/, (r) =>
    mode === 'loading'
      ? new Promise<void>(() => {})
      : mode === 'error'
        ? r.fulfill({
            status: 500,
            contentType: 'application/json',
            body: '{"success":false,"message":"boom"}',
          })
        : ok(r, mode === 'empty' ? [] : SCHOOLS),
  );
  await page.route(/\/api\/platform\/sms-overview/, (r) =>
    ok(r, mode === 'empty' ? { ...SMS, schools: [] } : SMS),
  );
  await page.route(/\/api\/platform\/sms\/topup-requests(\?|$)/, (r) => ok(r, TOPUPS));
  await page.route(/\/api\/platform\/access-code/, (r) => ok(r, { code: 'PLT-7K4Q' }));
  await page.route(/\/api\/platform\/schools\/\d+\/billing/, (r) =>
    ok(r, {
      status: 'trialing',
      plan_name: 'Annual',
      annual_price: 12000,
      currency: 'BDT',
      trial_started_at: at(-24),
      trial_ends_at: at(6),
      subscription_started_at: null,
      current_period_started_at: null,
      current_period_ends_at: null,
      cancelled_at: null,
      notes: "Head teacher asked for one more week to get the board's approval.",
      access_state: 'active',
      grace_ends_at: null,
    }),
  );
  await page.route(/\/api\/platform\/schools\/\d+\/admins(\?|$)/, (r) =>
    ok(r, [
      { id: 1, username: 'ags.admin', role: 'admin' },
      { id: 2, username: 'head.ags', role: 'admin' },
    ]),
  );
  const ET: [string, number, boolean, boolean, number[], number][] = [
    ['Half yearly', 1, false, true, [1, 2, 3, 4, 5, 6, 7, 8, 9], 27],
    ['Pre-test', 2, false, false, [1, 2, 3, 4], 4],
    ['Test', 3, false, true, [1, 2, 3, 4, 5, 6, 7, 8], 8],
    ['Annual', 4, true, true, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 30],
    ['Model test', 5, false, false, [3, 6, 8], 6],
    ['Class test', 6, false, false, [], 0],
  ];
  await page.route(/\/api\/platform\/exam-types(\?|$)/, (r) =>
    ok(
      r,
      ET.map(
        ([name, sort_order, is_year_end, assign_to_new_schools, school_ids, exam_count], i) => ({
          id: i + 1,
          name,
          sort_order,
          is_year_end,
          assign_to_new_schools,
          school_ids,
          exam_count,
          used_by: [],
        }),
      ),
    ),
  );
  await page.route(/\/api\/platform\/schools\/\d+\/classes/, (r) =>
    ok(r, [
      { class: 3, sections: ['A', 'B'], students: { A: 31, B: 31 } },
      { class: 4, sections: [], students: { '': 70 } },
      { class: 5, sections: [], students: { '': 81 } },
      { class: 6, sections: ['A', 'B', 'C'], students: { A: 30, B: 30 } },
      { class: 7, sections: [], students: { '': 92 } },
      { class: 8, sections: [], students: { '': 85 } },
      { class: 9, sections: ['Science', 'Humanities'], students: { Science: 48, Humanities: 42 } },
      { class: 10, sections: [], students: {} },
    ]),
  );
  await page.route(/\/api\/platform\/schools\/\d+\/sms-credentials/, (r) =>
    ok(r, {
      api_key_masked: null,
      api_url: '',
      sender_id: 'AGS School',
      service_type: 'onecode',
      estimated_sms: 1240,
      balance_message: null,
    }),
  );
}
async function open(page: Page, path: string, mode: Mode = 'ok', text = 'Overview') {
  await mock(page, mode);
  await page.goto(path);
  await page
    .getByText(text)
    .first()
    .waitFor({ state: 'attached', timeout: 45_000 })
    .catch(() => {});
  await page.waitForTimeout(1500);
}

const LAPTOP = { width: 1440, height: 900 };
const TABLET = { width: 834, height: 1180 };
const PHONE = { width: 390, height: 844 };

test('overview', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await open(page, '/platform');
  await shot(page, 'overview-laptop');
  await page.setViewportSize(TABLET);
  await shot(page, 'overview-tablet');
  await page.setViewportSize({ ...PHONE, height: 1300 });
  await shot(page, 'overview-phone');
});

test('overview states', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await open(page, '/platform', 'loading');
  await shot(page, 'overview-loading');
});

test('overview error', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await open(page, '/platform', 'error');
  await page.waitForTimeout(4000);
  await shot(page, 'overview-error');
});

test('schools', async ({ page }) => {
  await page.setViewportSize({ ...LAPTOP, height: 1000 });
  await open(page, '/platform/schools', 'ok', 'Schools');
  await shot(page, 'schools-laptop');
  await t(page.getByTestId('school-filter-needs').click());
  await shot(page, 'schools-needs');
  await t(page.getByTestId('school-filter-all').click());
  await t(page.getByTestId('school-search').fill('mirpur'));
  await shot(page, 'schools-nomatch');
  await t(page.getByTestId('school-search').fill(''));
  await page.setViewportSize({ width: 834, height: 1112 });
  await shot(page, 'schools-tablet');
  await page.setViewportSize(PHONE);
  await shot(page, 'schools-phone');
});

test('schools empty', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await open(page, '/platform/schools', 'empty', 'Schools');
  await shot(page, 'schools-empty');
});

test('school opens', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await open(page, '/platform/schools', 'ok', 'Schools');
  await t(page.getByTestId('school-row-2').click());
  await shot(page, 'school-open');
});

const SCHOOL = '/platform/schools?school=2';
test('school laptop sections', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await open(page, `${SCHOOL}&tab=identity`, 'ok', 'Azimpur Girls School');
  await shot(page, 'school-identity');
  await t(page.locator('input').nth(1).fill('আজিমপুর বালিকা বিদ্যালয়'));
  await t(page.locator('input').nth(2).fill('AGS2'));
  await shot(page, 'school-identity-unsaved');
  for (const tab of [
    'contact',
    'domains',
    'branding',
    'academic',
    'about',
    'admins',
    'billing',
    'sms',
  ]) {
    await t(page.getByTestId(`school-tab-${tab}`).first().click());
    await page.setViewportSize({
      ...LAPTOP,
      height: tab === 'billing' || tab === 'academic' || tab === 'sms' ? 1240 : 1000,
    });
    await shot(page, `school-${tab}`);
  }
  await t(page.getByTestId('billing-extend').click());
  await shot(page, 'school-billing-extended');
  await page.setViewportSize(LAPTOP);
  await t(page.getByTestId('school-more').click());
  await shot(page, 'school-more');
  await t(page.getByText('New passwords for all students').click());
  await shot(page, 'school-new-passwords');
});

test('new school', async ({ page }) => {
  await page.setViewportSize({ ...LAPTOP, height: 1040 });
  await open(page, '/platform/schools?school=new&tab=identity', 'ok', 'New school');
  await shot(page, 'new-school');
  await t(page.getByTestId('school-save').click());
  await shot(page, 'new-school-errors');
  await page.setViewportSize(PHONE);
  await shot(page, 'new-school-phone');
});

test('school tablet and phone', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 1112 });
  await open(page, `${SCHOOL}&tab=identity`, 'ok', 'Azimpur Girls School');
  await shot(page, 'school-tablet');
  await page.setViewportSize({ ...PHONE, height: 900 });
  await page.goto(SCHOOL);
  await page.waitForTimeout(2500);
  await shot(page, 'school-phone');
  for (const tab of ['contact', 'admins', 'billing', 'sms']) {
    await page.goto(`${SCHOOL}&tab=${tab}`);
    await page.waitForTimeout(2500);
    await shot(page, `school-phone-${tab}`);
  }
});

test('exam types', async ({ page }) => {
  await page.setViewportSize({ ...LAPTOP, height: 1340 });
  await open(page, '/platform/exam-types', 'ok', 'Catalogue');
  await shot(page, 'exam-types');
  await t(page.getByTestId('type-school-2').click());
  await page.setViewportSize(LAPTOP);
  await shot(page, 'exam-types-school');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ ...PHONE, height: 1400 });
  await page.waitForTimeout(800);
  await shot(page, 'exam-types-phone');
});

test('classes', async ({ page }) => {
  await page.setViewportSize({ ...LAPTOP, height: 1120 });
  await open(page, '/platform/classes', 'ok', 'Classes and sections');
  await t(page.getByText('Azimpur Girls School').first().click());
  await page.waitForTimeout(1500);
  await shot(page, 'classes');
  await t(page.getByTestId('classes-toggle-2').click());
  await shot(page, 'classes-unsaved');
  await page.setViewportSize({ ...PHONE, height: 1400 });
  await shot(page, 'classes-phone');
});

test('sms page', async ({ page }) => {
  await page.setViewportSize({ ...LAPTOP, height: 1260 });
  await open(page, '/platform/sms', 'ok', 'Shared account');
  await shot(page, 'sms');
  await t(page.getByText('Add 2,000').first().click());
  await page.setViewportSize(LAPTOP);
  await shot(page, 'sms-approve');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 834, height: 1300 });
  await shot(page, 'sms-tablet');
  await page.setViewportSize({ ...PHONE, height: 1500 });
  await shot(page, 'sms-phone');
});
