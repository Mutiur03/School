// Throwaway: fees overview, heads, structure, waivers, fee reports.
import { test, type Page } from '@playwright/test';
import { LAPTOP, open, PHONE, shot, t, TABLET } from '../../support/accounts-mock';

test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 6_000, timezoneId: 'Asia/Dhaka' });
const id = (page: Page, s: string) => page.getByTestId(s).first();
const TALL = { width: 1440, height: 1060 };

test('overview', async ({ page }) => {
  await open(page, '/fees/overview', TALL);
  await shot(page, 'Main');
  await page.setViewportSize(TABLET);
  await shot(page, 'TabletOverview');
  await page.setViewportSize({ width: 390, height: 1000 });
  await shot(page, 'PhoneOverview');
});
test('overview first use', async ({ page }) => {
  await open(page, '/fees/overview', LAPTOP, 'setup');
  await shot(page, 'LaptopFirstUse');
});
test('overview first use phone', async ({ page }) => {
  await open(page, '/fees/overview', PHONE, 'empty');
  await shot(page, 'PhoneFirstUse');
});
test('overview loading', async ({ page }) => {
  await open(page, '/fees/overview', LAPTOP, 'loading');
  await shot(page, 'LaptopLoading');
});
test('overview error', async ({ page }) => {
  await open(page, '/fees/overview', LAPTOP, 'error');
  await page.waitForTimeout(4000);
  await shot(page, 'LaptopError');
});
test('heads', async ({ page }) => {
  await open(page, '/fees/heads', LAPTOP);
  await shot(page, 'LaptopFeeHeads');
  await t(page.getByTestId('fee-heads-row').nth(2).click());
  await shot(page, 'LaptopFeeHeadForm');
  await page.keyboard.press('Escape');
  await page.setViewportSize(PHONE);
  await shot(page, 'PhoneFeeHeads');
  await t(page.getByText('Exam Fee').first().click());
  await shot(page, 'PhoneFeeHeadForm');
});
test('heads empty', async ({ page }) => {
  await open(page, '/fees/heads', LAPTOP, 'empty');
  await shot(page, 'LaptopFeeHeadsEmpty');
});
test('structure', async ({ page }) => {
  await open(page, '/fees/structure?class=7', LAPTOP);
  await t(id(page, 'amount-5').fill('350'));
  await shot(page, 'LaptopStructure');
  await page.setViewportSize(TABLET);
  await shot(page, 'TabletStructure');
  await page.setViewportSize(LAPTOP);
  await t(id(page, 'fee-class-8').click());
  await shot(page, 'LaptopStructureLeave');
  await t(id(page, 'confirm-dialog-confirm').click());
  await page.waitForTimeout(500);
  await t(id(page, 'copy-structure').click());
  await page.waitForTimeout(600);
  await shot(page, 'LaptopStructureCopy');
});
test('structure phone', async ({ page }) => {
  await open(page, '/fees/structure', PHONE);
  await shot(page, 'PhoneStructure');
  await t(id(page, 'fee-class-7').click());
  await t(id(page, 'amount-5').fill('300.555'));
  await shot(page, 'PhoneStructureClass');
});
test('waivers', async ({ page }) => {
  await open(page, '/fees/waivers', LAPTOP);
  await shot(page, 'LaptopWaivers');
  await t(id(page, 'add-waiver').click());
  await t(id(page, 'waiver-student').fill('nusrat'));
  await page.waitForTimeout(900);
  await shot(page, 'LaptopWaiverSearch');
  await t(id(page, 'waiver-hit-1').click());
  await t(id(page, 'waiver-head').click());
  await t(page.getByRole('menuitem', { name: 'Tuition Fee' }).click());
  await t(id(page, 'waiver-value').fill('25'));
  await page.waitForTimeout(700);
  await shot(page, 'LaptopWaiverForm');
  await page.setViewportSize(PHONE);
  await shot(page, 'PhoneWaiverForm');
  await page.keyboard.press('Escape');
  await shot(page, 'PhoneWaivers');
});
test('waivers empty', async ({ page }) => {
  await open(page, '/fees/waivers', LAPTOP, 'empty');
  await shot(page, 'LaptopWaiversEmpty');
});
test('reports', async ({ page }) => {
  await open(page, '/fees/reports', { width: 1440, height: 1120 });
  await shot(page, 'LaptopCollected');
  await page.setViewportSize({ width: 390, height: 1250 });
  await shot(page, 'PhoneCollected');
  await page.setViewportSize(LAPTOP);
  await t(id(page, 'fee-report-tabs-dues').click());
  await t(id(page, 'fee-class').click());
  await t(page.getByRole('menuitem', { name: 'Class Seven' }).click());
  await page.waitForTimeout(700);
  await shot(page, 'LaptopOwed');
  await page.setViewportSize({ width: 390, height: 1000 });
  await shot(page, 'PhoneOwed');
  await page.setViewportSize(LAPTOP);
  await t(id(page, 'fee-class').click());
  await t(page.getByRole('menuitem', { name: 'Class Eight' }).click());
  await page.waitForTimeout(700);
  await shot(page, 'LaptopOwedNone');
});
