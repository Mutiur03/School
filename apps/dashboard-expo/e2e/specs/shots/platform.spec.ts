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
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });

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
  { id: 1, amount: 2000, note: 'Results SMS next week', status: 'pending', created_at: at(-1), school: { id: 1, name: SCHOOLS[0]!.name, logo: null, sms_balance: 3120, self_hosted: false } },
  { id: 2, amount: 1000, note: null, status: 'pending', created_at: at(-2), school: { id: 9, name: SCHOOLS[8]!.name, logo: null, sms_balance: 900, self_hosted: false } },
];

type Mode = 'ok' | 'loading' | 'error' | 'empty';
async function mock(page: Page, mode: Mode = 'ok') {
  await page.route(/\/api\//, (r) =>
    r.fulfill({ status: 404, contentType: 'application/json', body: '{"success":false,"message":"Not found"}' }),
  );
  await page.route(/\/api\/auth\/sessions\/refresh/, (r) =>
    ok(r, { accessToken: 'shots', user: { id: 1, role: 'super_admin', name: 'Mutiur Rahman', email: 'admin@example.com' } }),
  );
  await page.route(/\/api\/platform\/schools(\?|$)/, (r) =>
    mode === 'loading'
      ? new Promise<void>(() => {})
      : mode === 'error'
        ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"success":false,"message":"boom"}' })
        : ok(r, mode === 'empty' ? [] : SCHOOLS),
  );
  await page.route(/\/api\/platform\/sms-overview/, (r) => ok(r, mode === 'empty' ? { ...SMS, schools: [] } : SMS));
  await page.route(/\/api\/platform\/sms\/topup-requests(\?|$)/, (r) => ok(r, TOPUPS));
  await page.route(/\/api\/platform\/access-code/, (r) => ok(r, { code: 'PLT-7K4Q' }));
}
async function open(page: Page, path: string, mode: Mode = 'ok', text = 'Overview') {
  await mock(page, mode);
  await page.goto(path);
  await page.getByText(text).first().waitFor({ state: 'attached', timeout: 45_000 }).catch(() => {});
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
