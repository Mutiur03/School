// Throwaway: the teacher panel.
import { test, type Page } from '@playwright/test';
import { LAPTOP, open, PHONE, shot, state, t, TABLET } from '../../support/teacher-mock';

test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 6_000, timezoneId: 'Asia/Dhaka' });
const id = (p: Page, s: string) => p.getByTestId(s).first();
const TALL = { width: 390, height: 1265 };

test('laptop home', async ({ page }) => {
  await open(page, '/teacher', LAPTOP);
  await shot(page, '01laptop');
});
test('laptop done', async ({ page }) => {
  await open(page, '/teacher', LAPTOP, { taken: true, now: '2026-12-22T14:40:00+06:00' });
  await shot(page, '02done');
});
test('tablet home', async ({ page }) => {
  await open(page, '/teacher', TABLET);
  await shot(page, '03tablet');
});
test('phone home', async ({ page }) => {
  await open(page, '/teacher', TALL);
  await shot(page, '04phone');
});
test('phone off', async ({ page }) => {
  await open(page, '/teacher', PHONE, {
    now: '2026-12-25T08:40:00+06:00',
    classes: 'one',
    holiday: true,
  });
  await shot(page, '05off');
});
test('phone no class', async ({ page }) => {
  await open(page, '/teacher', { width: 390, height: 914 }, { classes: 'none' });
  await shot(page, '06none');
});
test('phone loading', async ({ page }) => {
  await open(page, '/teacher', PHONE, { load: 'loading' });
  await shot(page, '07loading');
});
test('phone offline', async ({ page }) => {
  await open(page, '/teacher', TALL);
  state.offline = true;
  await t(id(page, 'tab-students').click());
  await page.waitForTimeout(500);
  await t(id(page, 'tab-dashboard').click());
  await page.waitForTimeout(9000);
  await shot(page, '08offline');
});
test('phone error', async ({ page }) => {
  await open(page, '/teacher', PHONE, { load: 'error' });
  await page.waitForTimeout(9000);
  await shot(page, '09error');
});
test('menu and links', async ({ page }) => {
  await open(page, '/teacher', PHONE);
  await t(id(page, 'navbar-menu').click());
  await shot(page, '21menu');
  await t(id(page, 'drawer-close').click());
  await page.waitForTimeout(500);
  await t(id(page, 'home-students-8A').click());
  await page.waitForTimeout(1200);
  await shot(page, '22students');
});
test('links open the class', async ({ page }) => {
  await open(page, '/teacher', LAPTOP);
  const go = async (what: string, name: string) => {
    await t(id(page, what).click());
    await page.waitForTimeout(1500);
    await shot(page, name);
    await t(id(page, 'nav-dashboard').click());
    await page.waitForTimeout(1500);
  };
  await go('home-runningAway-9Science', '31running');
  await go('home-attendance-8A', '32attendance');
  await go('home-marks-8A', '33marks');
  await go('home-marks-9Science', '34marks9');
  await go('home-students-9Science', '35students');
  await go('home-results-9Science', '36results');
});
test('admin home unchanged parts', async ({ page }) => {
  await open(page, '/students', { width: 1440, height: 500 }, { role: 'admin' });
  await shot(page, '41adminstudents');
});
const settings = '/teacher/settings';
test('laptop profile', async ({ page }) => {
  await open(page, settings, { width: 1440, height: 900 });
  await shot(page, '10profile');
  await t(id(page, 'open-password').click());
  await page.waitForTimeout(500);
  await t(page.getByLabel('Current password', { exact: true }).fill('oldpass1'));
  await t(page.getByLabel('New password', { exact: true }).fill('Shapla#2027'));
  await t(page.getByLabel('New password again', { exact: true }).fill('Shapla#2'));
  await shot(page, '11password');
});
test('tablet profile, password changed', async ({ page }) => {
  await open(page, settings, TABLET);
  await t(id(page, 'open-password').click());
  await page.waitForTimeout(500);
  await t(page.getByLabel('Current password', { exact: true }).fill('oldpass1'));
  await t(page.getByLabel('New password', { exact: true }).fill('Shapla#2027'));
  await t(page.getByLabel('New password again', { exact: true }).fill('Shapla#2027'));
  await t(id(page, 'change-password').click());
  await page.waitForTimeout(800);
  await shot(page, '12tablet');
});
test('phone profile', async ({ page }) => {
  await open(page, settings, { width: 390, height: 1180 });
  await shot(page, '13phone');
  await t(id(page, 'remove-signature').click());
  await shot(page, '16remove');
  await t(id(page, 'confirm-dialog-cancel').click());
  await page.waitForTimeout(400);
  await page.setViewportSize(PHONE);
  await t(id(page, 'open-password').click());
  await page.waitForTimeout(500);
  await t(page.getByLabel('Current password', { exact: true }).fill('oldpass1'));
  await t(page.getByLabel('New password', { exact: true }).fill('Shapla#2027'));
  await t(page.getByLabel('New password again', { exact: true }).fill('Shapla#2'));
  await shot(page, '15password');
});
test('phone new teacher', async ({ page }) => {
  await open(page, settings, { width: 390, height: 1240 }, { noPhoto: true });
  const chooser = page.waitForEvent('filechooser', { timeout: 6000 });
  await t(id(page, 'upload-photo').click());
  await t(
    chooser.then((c) =>
      c.setFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(3_560_000) }),
    ),
  );
  await shot(page, '14new');
});
test('devices', async ({ page }) => {
  await open(page, '/teacher/sessions', LAPTOP);
  await shot(page, '17devices');
  await page.setViewportSize(PHONE);
  await shot(page, '18phone');
  await t(id(page, 'sign-out-others').click());
  await shot(page, '19out');
});
test('only this device', async ({ page }) => {
  await open(page, '/teacher/sessions', PHONE, { oneDevice: true });
  await shot(page, '20one');
});
test('admin devices', async ({ page }) => {
  await open(page, '/sessions', LAPTOP, { role: 'admin' });
  await shot(page, '42admindevices');
});
test('student devices', async ({ page }) => {
  await open(page, '/student/sessions', PHONE, { role: 'student' });
  await shot(page, '43studentdevices');
});
