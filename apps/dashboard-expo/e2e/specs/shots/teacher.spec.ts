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
