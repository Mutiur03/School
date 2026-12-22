// Throwaway: the student panel.
import { test, type Page } from '@playwright/test';
import { LAPTOP, open, PHONE, shot, state, t, TABLET } from '../../support/student-mock';

test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 6_000, timezoneId: 'Asia/Dhaka' });
const id = (p: Page, s: string) => p.getByTestId(s).first();
const S = '/student';
const res = '/student/results/Half%20Yearly%20Exam?year=2026';
const tall = (height: number, width = 390) => ({ width, height });
const shots: [string, string, { width: number; height: number }, Parameters<typeof open>[3]?][] = [
  ['01home', S, LAPTOP],
  ['02homeT', S, TABLET],
  ['03homeP', S, tall(1245)],
  ['04off', S, PHONE, { now: '2026-12-25T08:40:00+06:00', off: true }],
  ['05new', S, PHONE, { fresh: true }],
  ['06load', S, PHONE, { load: 'loading' }],
  ['07err', S, PHONE, { load: 'error' }],
  ['10att', `${S}/attendance`, LAPTOP],
  ['11attT', `${S}/attendance`, TABLET],
  ['12attP', `${S}/attendance`, tall(1555)],
  ['13attNone', `${S}/attendance`, PHONE, { noDays: true }],
  ['14attLoad', `${S}/attendance`, PHONE, { load: 'loading' }],
  ['15attErr', `${S}/attendance`, PHONE, { load: 'error' }],
  ['20res', `${S}/results`, LAPTOP],
  ['21resP', `${S}/results`, PHONE],
  ['22resNone', `${S}/results`, PHONE, { noResults: true }],
  ['23one', res, tall(1230, 1440)],
  ['24oneT', res, TABLET],
  ['25oneP', res, tall(1080)],
  ['26oneFail', res, PHONE, { failed: true }],
  ['27oneNot', `${S}/results/Annual%20Exam?year=2026`, PHONE],
  ['28yearP', `${S}/results/Annual%20Exam?year=2025`, PHONE],
  ['29yearL', `${S}/results/Annual%20Exam?year=2025`, LAPTOP],
  ['30oneNone', res, PHONE, { noSheet: true }],
  ['31oneErr', res, PHONE, { markFail: true }],
  ['40me', `${S}/profile`, LAPTOP],
  ['41meT', `${S}/profile`, TABLET],
  ['42meP', `${S}/profile`, tall(1310)],
  ['43meErr', `${S}/profile`, PHONE, { load: 'error' }],
];
for (const [name, path, size, o] of shots)
  test(name, async ({ page }) => {
    await open(page, path, size, o);
    if (/err/i.test(name)) await page.waitForTimeout(9000);
    await shot(page, name);
  });
test('offline', async ({ page }) => {
  await open(page, S, tall(1245));
  state.offline = true;
  await t(id(page, 'tab-attendance').click());
  await page.waitForTimeout(500);
  await t(id(page, 'tab-dashboard').click());
  await page.waitForTimeout(9000);
  await shot(page, '08offline');
});
test('menu and links', async ({ page }) => {
  await open(page, S, PHONE);
  await t(id(page, 'navbar-menu').click());
  await shot(page, '09menu');
  await t(id(page, 'drawer-close').click());
  await page.waitForTimeout(500);
  await t(id(page, 'view-result').click());
  await page.waitForTimeout(1500);
  await shot(page, '32fromHome');
});
test('month and holiday', async ({ page }) => {
  await open(page, `${S}/attendance`, LAPTOP);
  await t(id(page, 'month-5').click());
  await page.waitForTimeout(400);
  await shot(page, '16may');
});
test('year', async ({ page }) => {
  await open(page, `${S}/results`, PHONE);
  await t(id(page, 'year-2025').click());
  await page.waitForTimeout(1500);
  await shot(page, '33year');
  await t(id(page, 'exam-2').click());
  await page.waitForTimeout(1500);
  await shot(page, '34opened');
});
test('tablet password and download', async ({ page }) => {
  await open(page, res, PHONE);
  await t(id(page, 'download-marksheet').click());
  await page.waitForTimeout(1500);
  await shot(page, '35downErr');
});
const fill = async (page: Page, again: string) => {
  await t(id(page, 'open-password').click());
  await page.waitForTimeout(500);
  await t(page.getByLabel('Current password', { exact: true }).fill('oldpass1'));
  await t(page.getByLabel('New password', { exact: true }).fill('shapla2027'));
  await t(page.getByLabel('New password again', { exact: true }).fill(again));
};
test('password phone', async ({ page }) => {
  await open(page, `${S}/profile`, PHONE);
  await fill(page, 'shapla2');
  await shot(page, '44pwP');
  await t(page.getByLabel('New password again', { exact: true }).fill('shapla2027'));
  await t(id(page, 'change-password').click());
  await page.waitForTimeout(900);
  await shot(page, '45changed');
  await t(id(page, 'open-devices').click());
  await page.waitForTimeout(1500);
  await shot(page, '46devices');
});
test('password laptop, wrong', async ({ page }) => {
  await open(page, `${S}/profile`, LAPTOP, { wrongPassword: true });
  await fill(page, 'shapla2027');
  await t(id(page, 'change-password').click());
  await page.waitForTimeout(900);
  await shot(page, '47pwL');
});
