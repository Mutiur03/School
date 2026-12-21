// Throwaway: collect fees and receipts screens.
import { test, type Page } from '@playwright/test';
import { LAPTOP, open, PHONE, shot, t, TABLET } from '../../support/accounts-mock';

test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 8_000, timezoneId: 'Asia/Dhaka' });
const id = (page: Page, s: string) => page.getByTestId(s).first();

test('collect laptop', async ({ page }) => {
  await open(page, '/fees/collect', LAPTOP);
  await shot(page, 'LaptopCollectIdle');
  await t(id(page, 'fee-find').fill('nusrat'));
  await page.waitForTimeout(900);
  await shot(page, 'LaptopCollectFind');
  await t(id(page, 'fee-hit-1').click());
  await page.setViewportSize({ width: 1440, height: 1240 });
  await page.waitForTimeout(700);
  await t(id(page, 'fee-collect').click());
  await shot(page, 'LaptopCollectAccount');
  await t(id(page, 'fee-pay-head').click());
  await t(page.getByRole('menuitem', { name: 'Cash in hand' }).click());
  await shot(page, 'LaptopCollect');
  await t(id(page, 'fee-collect').click());
  await page.setViewportSize(LAPTOP);
  await shot(page, 'LaptopCollectConfirm');
  await t(id(page, 'confirm-dialog-confirm').click());
  await page.waitForTimeout(1200);
  await shot(page, 'LaptopCollectDone');
});
test('collect blocked', async ({ page }) => {
  await open(page, '/fees/collect?student=5', LAPTOP);
  await shot(page, 'LaptopCollectBlocked');
});
test('collect no accounts', async ({ page }) => {
  await open(page, '/fees/collect?student=1', LAPTOP, 'none');
  await shot(page, 'LaptopCollectNoAccounts');
});
test('collect tablet', async ({ page }) => {
  await open(page, '/fees/collect?student=1', TABLET);
  await shot(page, 'TabletCollect');
  await t(id(page, 'fee-options').click());
  await shot(page, 'TabletCollectOptions');
});
test('collect phone', async ({ page }) => {
  await open(page, '/fees/collect', PHONE);
  await t(id(page, 'fee-find').fill('nusrat'));
  await page.waitForTimeout(900);
  await shot(page, 'PhoneFind');
  await t(id(page, 'fee-hit-1').click());
  await page.waitForTimeout(900);
  await t(id(page, 'fee-collect').click());
  await shot(page, 'PhoneCollectNoAccount');
  await t(page.keyboard.press('Escape'));
  await t(id(page, 'fee-pay-head').click());
  await t(page.getByRole('menuitem', { name: 'Cash in hand' }).click());
  await shot(page, 'PhoneCollect');
  await t(id(page, 'fee-collect').click());
  await shot(page, 'PhoneConfirm');
  await t(id(page, 'confirm-dialog-confirm').click());
  await page.waitForTimeout(1200);
  await shot(page, 'PhoneDone');
});
test('receipts laptop', async ({ page }) => {
  await open(page, '/fees/receipts', LAPTOP);
  await shot(page, 'LaptopReceipts');
  await t(page.getByTestId('fee-receipts-row').first().click());
  await page.waitForTimeout(700);
  await shot(page, 'LaptopReceiptOpen');
  await t(id(page, 'fee-receipt-delete').click());
  await shot(page, 'LaptopReceiptDelete');
  await t(id(page, 'confirm-dialog-cancel').click());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await t(id(page, 'fee-receipt-no').fill('2045'));
  await page.waitForTimeout(900);
  await shot(page, 'LaptopReceiptsNone');
});
test('receipts small', async ({ page }) => {
  await open(page, '/fees/receipts', TABLET);
  await shot(page, 'TabletReceipts');
  await page.setViewportSize(PHONE);
  await shot(page, 'PhoneReceipts');
  await t(id(page, 'fee-receipts-filter').click());
  await shot(page, 'PhoneReceiptsFilters');
  await t(page.getByText('Done').first().click());
  await page.waitForTimeout(500);
  await t(page.getByTestId('fee-receipts-card').first().click());
  await page.waitForTimeout(700);
  await shot(page, 'PhoneReceiptOpen');
});
