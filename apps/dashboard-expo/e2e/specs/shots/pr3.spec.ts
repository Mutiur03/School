// Throwaway: account heads, cost centers, vouchers and fiscal years.
import { test, type Page } from '@playwright/test';
import { LAPTOP, open, PHONE, shot, t, TABLET } from '../../support/accounts-mock';

test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 6_000, timezoneId: 'Asia/Dhaka' });
const id = (page: Page, s: string) => page.getByTestId(s).first();
/** Open the select called `label` (last one on the page: dialogs draw on top) and choose. */
const pick = async (page: Page, label: string, option: string | RegExp) => {
  await t(page.getByRole('button', { name: label }).last().click());
  await t(page.getByRole('menuitem', { name: option }).first().click());
  await page.waitForTimeout(300);
};

test('heads laptop', async ({ page }) => {
  await open(page, '/accounts/heads', { width: 1440, height: 1400 });
  await shot(page, 'LaptopHeads');
  await page.setViewportSize(LAPTOP);
  await t(id(page, 'add-acc-head').click());
  await t(id(page, 'acc-head-name').fill('Janata Bank'));
  await t(id(page, 'acc-head-type').click());
  await t(page.getByRole('menuitem', { name: /^Assets/ }).click());
  await t(id(page, 'acc-head-cash').click());
  await shot(page, 'LaptopHeadForm');
  await t(page.keyboard.press('Escape'));
  await page.waitForTimeout(400);
  await t(page.getByText('Sonali Bank', { exact: true }).first().click());
  await t(id(page, 'opening-balance').fill('352000'));
  await t(id(page, 'acc-head-submit').click());
  await shot(page, 'LaptopHeadOpening');
});
test('heads empty', async ({ page }) => {
  await open(page, '/accounts/heads', LAPTOP, 'empty');
  await shot(page, 'LaptopHeadsEmpty');
  await t(id(page, 'starter-open').click());
  await shot(page, 'LaptopStarter');
});
test('heads phone', async ({ page }) => {
  await open(page, '/accounts/heads', { width: 390, height: 1100 });
  await shot(page, 'PhoneHeads');
  await t(id(page, 'add-acc-head').click());
  await t(id(page, 'acc-head-type').click());
  await t(page.getByRole('menuitem', { name: /^Assets/ }).click());
  await t(id(page, 'acc-head-cash').click());
  await shot(page, 'PhoneHeadForm');
});
test('centers', async ({ page }) => {
  await open(page, '/accounts/cost-centers', LAPTOP);
  await shot(page, 'LaptopCenters');
  await t(id(page, 'add-cost-center').click());
  await shot(page, 'LaptopCenterForm');
});
test('centers empty', async ({ page }) => {
  await open(page, '/accounts/cost-centers', LAPTOP, 'empty');
  await shot(page, 'LaptopCentersEmpty');
});
test('centers phone', async ({ page }) => {
  await open(page, '/accounts/cost-centers', PHONE);
  await shot(page, 'PhoneCenters');
});
test('vouchers', async ({ page }) => {
  await open(page, '/accounts/vouchers', LAPTOP);
  await shot(page, 'LaptopVouchers');
  await t(page.getByText('RV-2291').first().click());
  await shot(page, 'LaptopVoucherLocked');
  await t(page.keyboard.press('Escape'));
  await page.waitForTimeout(400);
  await t(page.getByRole('button', { name: 'More actions for PV-2287' }).click());
  await t(page.getByText('Delete voucher').first().click());
  await shot(page, 'LaptopVoucherDelete');
});
test('voucher forms', async ({ page }) => {
  await open(page, '/accounts/vouchers', LAPTOP);
  await t(id(page, 'new-voucher').click());
  await shot(page, 'LaptopVoucherBlank');
  await t(id(page, 'voucher-save').click());
  await shot(page, 'LaptopVoucherMissing');
  await pick(page, 'Paid from', 'Sonali Bank');
  await pick(page, 'Spent on 1', 'Electricity');
  await t(id(page, 'row-amount-0').fill('5350'));
  await t(id(page, 'voucher-add-line').click());
  await pick(page, 'Spent on 2', 'Repairs');
  await t(id(page, 'row-amount-1').fill('1200'));
  await shot(page, 'LaptopVoucherExpense');
  await pick(page, 'Spent on 2', /New expense account/);
  await t(id(page, 'quick-head-name').fill('Repairs'));
  await shot(page, 'LaptopVoucherQuick');
  await t(page.getByRole('button', { name: 'Back to voucher' }).click());
  await t(id(page, 'mode-contra').click());
  await pick(page, 'From', 'Cash in hand');
  await pick(page, 'To', 'Sonali Bank');
  await t(id(page, 'transfer-amount').fill('20000'));
  await shot(page, 'LaptopVoucherTransfer');
  await t(id(page, 'mode-journal').click());
  await pick(page, 'Account 1', /Staff salaries/);
  await t(id(page, 'grid-debit-0').fill('25000'));
  await pick(page, 'Account 2', /Salaries payable/);
  await t(id(page, 'grid-credit-1').fill('24500'));
  await shot(page, 'LaptopVoucherJournal');
});
test('vouchers empty', async ({ page }) => {
  await open(page, '/accounts/vouchers', LAPTOP, 'empty');
  await shot(page, 'LaptopVouchersEmpty');
});
test('voucher tablet', async ({ page }) => {
  await open(page, '/accounts/vouchers', TABLET);
  await shot(page, 'TabletVouchers');
  await t(id(page, 'new-voucher').click());
  await shot(page, 'TabletVoucher');
});
test('vouchers phone', async ({ page }) => {
  await open(page, '/accounts/vouchers', PHONE);
  await shot(page, 'PhoneVouchers');
  await t(id(page, 'new-voucher').click());
  await shot(page, 'PhoneVoucherBlank');
  await pick(page, 'Paid from', 'Sonali Bank');
  await t(id(page, 'voucher-add-line').click());
  await pick(page, 'Expenses', 'Electricity');
  await t(id(page, 'row-amount-0').fill('5350'));
  await shot(page, 'PhoneVoucherLine');
  await t(id(page, 'voucher-line-done').click());
  await page.waitForTimeout(400);
  await shot(page, 'PhoneVoucherExpense');
  await t(id(page, 'mode-journal').click());
  await t(id(page, 'voucher-add-line').click());
  await pick(page, 'Account', /Staff salaries/);
  await t(id(page, 'grid-amount').fill('25000'));
  await t(id(page, 'voucher-line-done').click());
  await page.waitForTimeout(400);
  await t(id(page, 'voucher-add-line').click());
  await pick(page, 'Account', /Salaries payable/);
  await t(id(page, 'side-credit').click());
  await t(id(page, 'grid-amount').fill('24500'));
  await shot(page, 'PhoneVoucherSide');
  await t(id(page, 'voucher-line-done').click());
  await page.waitForTimeout(400);
  await shot(page, 'PhoneVoucherJournal');
});
test('years', async ({ page }) => {
  await open(page, '/accounts/years', LAPTOP);
  await shot(page, 'LaptopYears');
  await t(id(page, 'close-2026').click());
  await shot(page, 'LaptopYearClose');
  await t(id(page, 'close-year-keep').click());
  await page.waitForTimeout(400);
  await t(id(page, 'reopen-2025').click());
  await shot(page, 'LaptopYearReopen');
});
test('years phone', async ({ page }) => {
  await open(page, '/accounts/years', PHONE);
  await shot(page, 'PhoneYears');
});
