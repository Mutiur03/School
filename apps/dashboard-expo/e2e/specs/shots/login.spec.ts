// Throwaway: screenshots of each sign-in mockup screen, with the reset API mocked.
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
const ok = (r: Route, data: unknown = {}) =>
  r.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data, message: 'Code sent' }),
  });
const fail = (r: Route, status: number, message: string) =>
  r.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ success: false, message }),
  });

async function open(page: Page) {
  await page.goto('/login');
  await page
    .getByTestId('login-submit')
    .waitFor({ timeout: 45_000 })
    .catch(() => {});
  await page.waitForTimeout(1500);
}
const id = (page: Page, s: string) => page.getByTestId(s).first();

for (const [p, w, h] of [
  ['laptop', 1440, 900],
  ['tablet', 834, 1194],
  ['phone', 390, 844],
] as const) {
  test.describe(p, () => {
    test.use({ viewport: { width: w, height: h } });
    test(`${p} sign in`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.route(/password-reset\/request/, (r) => ok(r));
      let codeTries = 0;
      await page.route(/password-reset\/check-code/, (r) =>
        codeTries++ === 0
          ? fail(r, 400, 'That code has expired. Codes work for 10 minutes.')
          : ok(r),
      );
      await page.route(/password-reset\/verify/, (r) => ok(r));
      await open(page);
      await t(id(page, 'login-role-teacher').click());
      await t(id(page, 'login-identifier').fill('nasrin.akter@gmail.com'));
      await t(id(page, 'login-password').fill('Dhaka2026x'));
      await shot(page, `${p}-1-teacher`);
      // mistakes
      await t(id(page, 'login-identifier').fill('nasrin.akter@gmail'));
      await t(id(page, 'login-password').fill(''));
      await t(id(page, 'login-submit').click());
      await shot(page, `${p}-2-mistakes`);
      // admin, wrong details (real server)
      await t(id(page, 'login-role-admin').click());
      await t(id(page, 'login-identifier').fill('headoffice'));
      await t(id(page, 'login-password').fill('wrong-password'));
      await t(id(page, 'login-submit').click());
      await page
        .getByText("Those details didn't match")
        .waitFor({ timeout: 15_000 })
        .catch(() => {});
      await shot(page, `${p}-3-admin-wrong`);
      // student, signing in (never answers)
      await page.route(/student\/sessions/, () => new Promise<void>(() => {}));
      await t(id(page, 'login-role-student').click());
      await t(id(page, 'login-identifier').fill('204517'));
      await t(id(page, 'login-password').fill('Dhaka2026x'));
      await t(id(page, 'login-submit').click());
      await shot(page, `${p}-4-signing-in`);
      // reset flow
      await page.goto('/forgot-password?role=teacher&id=nasrin.akter%40gmail.com');
      await page.waitForTimeout(2500);
      await shot(page, `${p}-5-reset-account`);
      await t(page.getByText('Send code').last().click());
      await page.waitForTimeout(1200);
      await page.keyboard.type('4815');
      await shot(page, `${p}-6-reset-code`);
      await page.keyboard.type('92');
      await page.waitForTimeout(1200);
      await shot(page, `${p}-7-reset-expired`);
      // the resend cooldown runs 60s; wait it out, then a good code
      await page.waitForTimeout(61_000);
      await t(page.getByText('Send a new code').last().click());
      await page.waitForTimeout(1200);
      await page.keyboard.type('481592');
      await page.waitForTimeout(1500);
      await page.keyboard.type('Dhaka2026');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await page.keyboard.type('Dhaka2026');
      await shot(page, `${p}-8-reset-password`);
      await t(page.getByText('Save new password').last().click());
      await page.waitForTimeout(1500);
      await shot(page, `${p}-9-reset-done`);
    });
  });
}
