// Throwaway: screenshots of each settings mockup screen, with the API mocked.
import type { Page, Route } from '@playwright/test';
import { test } from '../../fixtures';

const DIR = 'test-results/shots';
test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 8_000 });
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(800);
  await page
    .screenshot({ path: `${DIR}/${name}.png`, timeout: 15_000, fullPage: true })
    .catch((e) => console.log('SHOTFAIL', name, String(e).slice(0, 200)));
};
const t = (p: Promise<unknown>) => p.catch((e) => console.log('STEPFAIL', String(e).slice(0, 200)));
const json = (r: Route, body: unknown) =>
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: body }) });

const SCHOOL = {
  id: 1,
  name: 'Lalbagh Pilot High School',
  shortName: 'LBPHS',
  nameBn: 'লালবাগ পাইলট উচ্চ বিদ্যালয়',
  logo: null,
  headerLogo: null,
  subdomain: 'lbphs',
  customDomain: 'lbphs.gov.bd',
  district: 'Dhaka',
  upazila: 'Lalbagh',
  eiin: '108642',
  schoolCode: '4417',
  centerCode: '221',
  board: 'Dhaka',
  medium: 'Bangla',
  ownership: 'Government',
  gender: 'Combined',
  establishedIn: 1962,
  phone: '01712-345678',
  email: 'info@lbphs.gov.bd',
  address: 'Lalbagh Road, Lalbagh, Dhaka',
  weeklyOffDays: [5, 6],
  classes: [
    { class: -2, sections: [] },
    { class: -1, sections: [] },
    { class: 0, sections: [] },
    ...[1, 2, 3, 4, 5].map((c) => ({ class: c, sections: ['A', 'B'] })),
    ...[6, 7, 8, 9].map((c) => ({ class: c, sections: ['A', 'B', 'C'] })),
    { class: 10, sections: [] },
  ],
};

type Mode = 'ok' | 'loading' | 'error';
async function mock(page: Page, mode: Mode) {
  await page.route(/\/api\/school(\?|$)/, (r) =>
    mode === 'loading'
      ? new Promise<void>(() => {})
      : mode === 'error'
        ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"success":false,"message":"down"}' })
        : json(r, SCHOOL),
  );
  await page.route(/\/api\/admission-settings(\?|$)/, (r) =>
    mode === 'loading'
      ? new Promise<void>(() => {})
      : json(r, { admission_year: 2027, admission_open: true, class_list: 'Play, Nine' }),
  );
  await page.route(/\/api\/sms\/settings(\?|$)/, (r) =>
    mode === 'loading' ? new Promise<void>(() => {}) : json(r, { is_active: true, send_to_absent: true }),
  );
  await page.route(/\/api\/sms\/balance(\?|$)/, (r) =>
    json(r, { estimatedSms: 1240, message: null, selfHosted: false }),
  );
  await page.route(/\/api\/school\/billing(\?|$)/, (r) =>
    mode === 'loading'
      ? new Promise<void>(() => {})
      : json(r, {
          status: 'active',
          plan_name: 'Yearly plan',
          access_state: 'active',
          access_ends_at: '2027-06-30T06:00:00.000Z',
        }),
  );
  await page.route(/\/api\/school-codes(\?|$)/, (r) =>
    mode === 'loading'
      ? new Promise<void>(() => {})
      : json(r, [1, 2, 3].map((id) => ({ id, code: `CODE${id}`, role_hint: null, created_at: '2026-12-01', expires_at: null, status: 'active' }))),
  );
  await page.route(/\/api\/auth\/sessions(\?|$)/, (r) =>
    r.request().method() === 'GET' ? json(r, [{ id: 'a' }, { id: 'b' }]) : r.continue(),
  );
}

const open = async (page: Page, mode: Mode) => {
  await mock(page, mode);
  await page.goto('/settings');
  await page.getByText('Settings').first().waitFor({ state: 'attached', timeout: 45_000 }).catch(() => {});
  await page.waitForTimeout(mode === 'error' ? 12_000 : 2500);
};

for (const [p, w, h] of [['laptop', 1440, 1000], ['tablet', 834, 1112], ['phone', 390, 844]] as const) {
  test.describe(p, () => {
    test.use({ viewport: { width: w, height: h } });
    test(`${p} settings`, async ({ adminPage: page }) => {
      test.setTimeout(150_000);
      await open(page, 'ok');
      await shot(page, `${p}-settings`);
      if (p !== 'phone') {
        await t(page.getByTestId('settings-technical').first().click());
        await shot(page, `${p}-settings-technical`);
      }
      await t(page.getByTestId('weekly-off-change').first().click());
      await shot(page, `${p}-settings-offdays`);
      await t(page.getByTestId('weekly-off-save').first().click());
      await page.waitForTimeout(1200);
      await shot(page, `${p}-settings-saved`);
      if (p === 'phone') {
        await t(page.getByTestId('settings-school').first().click());
        await shot(page, `${p}-settings-profile`);
        await t(page.getByTestId('settings-back').first().click());
        await t(page.getByTestId('settings-about-row').first().click());
        await shot(page, `${p}-settings-about`);
      }
    });
    for (const mode of ['loading', 'error'] as const) {
      test(`${p} settings ${mode}`, async ({ adminPage: page }) => {
        test.setTimeout(120_000);
        await open(page, mode);
        await shot(page, `${p}-settings-${mode}`);
      });
    }
  });
}
