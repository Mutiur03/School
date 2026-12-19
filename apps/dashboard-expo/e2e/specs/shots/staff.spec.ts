// Throwaway: screenshots of each staff mockup screen, with the staff API mocked.
import type { Page, Route } from '@playwright/test';
import { test } from '../../fixtures';

const DIR = 'test-results/shots';
test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 8_000 });
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(800);
  await page
    .screenshot({ path: `${DIR}/${name}.png`, timeout: 15_000 })
    .catch((e) => console.log('SHOTFAIL', name, String(e).slice(0, 200)));
};
const t = (p: Promise<unknown>) => p.catch((e) => console.log('STEPFAIL', String(e).slice(0, 200)));
const json = (r: Route, body: unknown) =>
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: body }) });
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8+P9/PQAJYwPUZ5Y5aAAAAABJRU5ErkJggg==',
  'base64',
);

const S: [string, string | null, string, string | null, string | null, boolean][] = [
  ['Abdul Karim', 'Office Assistant', '01712345678', 'karim.office@gmail.com', 'Lalbagh, Dhaka', true],
  ['Rokeya Begum', 'Office Assistant', '01819223344', null, 'Azimpur, Dhaka', true],
  ['Mizanur Rahman', 'Accountant', '01911456789', 'mizan.acc@gmail.com', 'Hazaribagh, Dhaka', true],
  ['Shahidul Islam', 'Computer Operator', '01556778899', 'shahid.co@yahoo.com', 'Lalbagh, Dhaka', false],
  ['Nasrin Akter', 'Librarian', '01716554433', 'nasrin.lib@gmail.com', 'Chawkbazar, Dhaka', true],
  ['Jamal Uddin', 'Lab Assistant', '01822334455', null, 'Kamrangirchar, Dhaka', false],
  ['Habibur Rahman', 'Lab Assistant', '01733445566', null, null, true],
  ['Md. Sohel', 'Night Guard', '01644556677', null, 'Lalbagh, Dhaka', false],
  ['Abul Hossain', 'Night Guard', '01955667788', null, 'Bakshibazar, Dhaka', true],
  ['Rina Das', 'Cleaner', '01366778899', null, 'Lalbagh, Dhaka', false],
  ['Kamal Mia', 'Cleaner', '01877889900', null, null, true],
  ['Fatema Khatun', 'Peon', '01788990011', null, 'Azimpur, Dhaka', true],
  ['Tariqul Islam', null, '01599001122', null, null, false],
];
const ROWS = S.map(([name, designation, phone, email, address, photo], i) => ({
  id: i + 1,
  name,
  designation,
  phone,
  email,
  address,
  image: photo ? `staff/${i + 1}.png` : null,
}));

type Mode = 'ok' | 'loading' | 'empty';
async function mock(page: Page, mode: Mode) {
  await page.route(/\.(png|jpe?g)(\?.*)?$/, (r) =>
    r.request().url().includes('/staff/') ? r.fulfill({ status: 200, contentType: 'image/png', body: PNG }) : r.continue(),
  );
  await page.route(/\/api\/staff(\?|$)/, (r) => {
    if (r.request().method() !== 'GET') return r.fulfill({ status: 409, contentType: 'application/json', body: '{"success":false,"message":"One or more emails already exist"}' });
    return mode === 'loading' ? new Promise<void>(() => {}) : json(r, mode === 'empty' ? [] : ROWS);
  });
}
const open = async (page: Page, mode: Mode) => {
  await mock(page, mode);
  await page.goto('/staff');
  await page.getByText('Staff').first().waitFor({ state: 'attached', timeout: 45_000 }).catch(() => {});
  await page.waitForTimeout(2500);
};
const id = (page: Page, s: string) => page.getByTestId(s).first();

for (const [p, w, h] of [['laptop', 1440, 1000], ['tablet', 834, 1112], ['phone', 390, 844]] as const) {
  test.describe(p, () => {
    test.use({ viewport: { width: w, height: h } });
    test(`${p} staff`, async ({ adminPage: page }) => {
      test.setTimeout(180_000);
      await open(page, 'ok');
      await shot(page, `${p}-1-list`);
      await t(id(page, 'staff-row-3').click());
      await shot(page, `${p}-2-person`);
      await t(id(page, 'staff-more').click());
      await shot(page, `${p}-3-more`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(500);
      if (p === 'phone') {
        await page.goto('/staff');
        await page.waitForTimeout(2500);
        await t(id(page, 'staff-row-4').click());
        await shot(page, `${p}-2b-person-nophoto`);
        await page.goto('/staff');
        await page.waitForTimeout(2500);
      } else {
        await t(id(page, 'staff-row-4').click());
        await shot(page, `${p}-2b-person-nophoto`);
        await t(id(page, 'staff-details-close').click());
      }
      if (p !== 'laptop') {
        await t(id(page, 'staff-filter').click());
        await t(id(page, 'staff-designation-Night Guard').click());
        await t(id(page, 'staff-designation-Cleaner').click());
        await shot(page, `${p}-4-filter`);
        await page.goto('/staff');
        await page.waitForTimeout(2500);
      }
      await t(id(page, 'staff-search').fill('karim rah'));
      await shot(page, `${p}-5-nomatch`);
      await page.goto('/staff');
      await page.waitForTimeout(2500);
      await t(id(page, 'add-staff').click());
      await shot(page, `${p}-6-add`);
      await t(id(page, 'staff-form-name').fill('Abdul Karim 2'));
      await t(id(page, 'staff-form-phone').fill('0171234567'));
      await t(id(page, 'staff-form-email').fill('karim.office@gmail.com'));
      await t(id(page, 'staff-submit').click());
      await page.waitForTimeout(800);
      await shot(page, `${p}-7-add-errors`);
    });
    test(`${p} staff edit remove`, async ({ adminPage: page }) => {
      test.setTimeout(150_000);
      await open(page, 'ok');
      await t(id(page, 'staff-row-3').click());
      await t(id(page, 'staff-edit').click());
      await shot(page, `${p}-8-edit`);
      await page.goto('/staff');
      await page.waitForTimeout(2500);
      await t(id(page, 'staff-row-4').click());
      await t(id(page, 'staff-more').click());
      await t(id(page, 'staff-action-remove').click());
      await shot(page, `${p}-9-remove`);
    });
    for (const mode of ['loading', 'empty'] as const) {
      test(`${p} staff ${mode}`, async ({ adminPage: page }) => {
        test.setTimeout(120_000);
        await open(page, mode);
        await shot(page, `${p}-0-${mode}`);
      });
    }
  });
}
