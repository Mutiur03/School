// Throwaway: admission and registration settings, admission results.
import fs from 'node:fs';
import { test, type Page } from '@playwright/test';
import { open, PHONE, shot, t, TABLET } from '../../support/admission-mock';

test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 6_000, timezoneId: 'Asia/Dhaka' });
const S = '/admission/settings';
const R = '/admission/result';
const R9 = '/registration/class-9';
const TALL = { width: 1440, height: 1320 };
const L = { width: 1440, height: 900 };
const id = (p: Page, s: string) => p.getByTestId(s).first();
const settings = async (p: Page) => {
  await t(id(p, 'reg-tab-settings').click());
  await p.waitForTimeout(500);
};
const upload = async (p: Page) => {
  const file = '/tmp/class-7-waiting-1.pdf';
  fs.writeFileSync(file, Buffer.alloc(62 * 1024 * 1024));
  const chooser = p.waitForEvent('filechooser', { timeout: 6000 });
  await t(id(p, 'result-7-waiting_list_1-add').click());
  await t(chooser.then((c) => c.setFiles(file)));
  await p.waitForTimeout(600);
};

test('admission settings', async ({ page }) => {
  await open(page, S, TALL);
  await shot(page, 'AS1');
  await t(id(page, 'admission-class-row-7').click());
  await t(id(page, 'admission-class-9').click());
  await t(id(page, 'admission-year').fill('20'));
  await t(id(page, 'admission-lists-7').fill('Merit list, Waiting list'));
  await t(id(page, 'admission-save').click());
  await shot(page, 'AS1dirty');
});
test('admission settings missing', async ({ page }) => {
  await open(page, S, TALL, 'ok', true);
  await t(id(page, 'admission-serials-8').fill('1-30'));
  await shot(page, 'AS2');
});
test.only('results', async ({ page }) => {
  await open(page, R, L);
  await shot(page, 'AR1');
  await t(id(page, 'result-6-merit_list-more').click());
  await shot(page, 'AR1menu');
  await t(page.getByRole('menuitem', { name: /Remove/ }).click());
  await shot(page, 'AR1remove');
  await t(id(page, 'confirm-dialog-cancel').click());
  await page.waitForTimeout(400);
  await upload(page);
  await shot(page, 'AR2ready');
  await t(id(page, 'result-submit').click());
  await page.waitForTimeout(4000);
  await shot(page, 'AR2');
  await t(id(page, 'result-cancel').click());
  await page.waitForTimeout(500);
  await shot(page, 'AR2cancel');
});
test('results loading', async ({ page }) => {
  await open(page, R, L, 'loading');
  await shot(page, 'ARloading');
});
test('registration settings', async ({ page }) => {
  await open(page, R9, TALL);
  await settings(page);
  await shot(page, 'RG2');
  await t(id(page, 'reg-rolls-1').fill('1 to 48'));
  await t(id(page, 'reg-classmates-custom').click());
  await shot(page, 'RG2dirty');
  await t(id(page, 'reg-tab-registrations').click());
  await shot(page, 'RG2leave');
});
test('new batch', async ({ page }) => {
  await open(page, R9, TALL);
  await settings(page);
  await t(id(page, 'reg-year').click());
  await page.waitForTimeout(400);
  await t(page.getByRole('menuitem', { name: 'SSC 2030' }).click());
  await page.waitForTimeout(800);
  await shot(page, 'RG3');
});
test('no sections', async ({ page }) => {
  await open(page, '/registration/class-6', TALL, 'ok', false, true);
  await settings(page);
  await shot(page, 'ROS');
});
test('tablet', async ({ page }) => {
  await open(page, S, { ...TABLET, height: 1300 });
  await shot(page, 'TS1');
});
test.only('tablet results', async ({ page }) => {
  await open(page, R, TABLET);
  await shot(page, 'TR1');
});
test.only('tablet registration', async ({ page }) => {
  await open(page, R9, { ...TABLET, height: 1300 });
  await settings(page);
  await shot(page, 'TG2');
});
test('phone settings', async ({ page }) => {
  await open(page, S, { ...PHONE, height: 1000 }, 'ok', true);
  await shot(page, 'PS1');
  await t(id(page, 'admission-class-row-8').click());
  await shot(page, 'PS2');
  await t(id(page, 'admission-lists-8').fill('Merit list'));
  await t(id(page, 'navbar-back').click());
  await shot(page, 'PS1dirty');
  await t(id(page, 'admission-step-notice').click());
  await shot(page, 'PSnotice');
});
test('phone results', async ({ page }) => {
  await open(page, R, PHONE);
  await shot(page, 'PR1');
  await upload(page);
  await t(id(page, 'result-submit').click());
  await page.waitForTimeout(4000);
  await shot(page, 'PR2');
});
test('phone registration settings', async ({ page }) => {
  await open(page, R9, PHONE);
  await settings(page);
  await shot(page, 'PG2');
  await t(id(page, 'reg-step-2').click());
  await shot(page, 'PG4');
  await t(id(page, 'navbar-back').click());
  await t(id(page, 'reg-step-classmates').click());
  await t(id(page, 'reg-classmates-custom').click());
  await shot(page, 'PGclassmates');
});
