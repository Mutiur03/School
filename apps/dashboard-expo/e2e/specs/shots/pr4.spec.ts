// Throwaway: account reports.
import { test, type Page } from '@playwright/test';
import { open, shot, t, TABLET } from '../../support/accounts-mock';

test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 6_000, timezoneId: 'Asia/Dhaka' });
const id = (page: Page, s: string) => page.getByTestId(s).first();
const L = { width: 1440, height: 1000 };
const P = { width: 390, height: 1100 };

test('ledger', async ({ page }) => {
  await open(page, '/accounts/reports/ledger', L);
  await shot(page, 'LaptopLedgerPick');
  await t(id(page, 'ledger-pick-1').click());
  await page.waitForTimeout(600);
  await shot(page, 'LaptopLedger');
});
test('ledger phone', async ({ page }) => {
  await open(page, '/accounts/reports/ledger', P);
  await t(id(page, 'ledger-pick-1').click());
  await page.waitForTimeout(600);
  await shot(page, 'PhoneLedger');
});
for (const [name, path] of [
  ['Trial', 'trial-balance'],
  ['Income', 'income-expense'],
  ['Balance', 'balance-sheet'],
  ['CostReport', 'cost-center'],
] as const) {
  test(name, async ({ page }) => {
    await open(
      page,
      `/accounts/reports/${path}`,
      name === 'Trial' ? { width: 1440, height: 1300 } : L,
    );
    await shot(page, `Laptop${name}`);
  });
  test(`${name} phone`, async ({ page }) => {
    await open(page, `/accounts/reports/${path}`, P, 'ok', 500);
    await shot(page, `Phone${name}`);
  });
}
test('trial off', async ({ page }) => {
  await open(page, '/accounts/reports/trial-balance', { width: 1440, height: 1300 }, 'ok', 500);
  await shot(page, 'LaptopTrialOff');
});
test('trial tablet', async ({ page }) => {
  await open(page, '/accounts/reports/trial-balance', TABLET);
  await shot(page, 'TabletTrial');
});
test('none', async ({ page }) => {
  await open(page, '/accounts/reports/income-expense', L, 'empty');
  await shot(page, 'LaptopReportNone');
});
