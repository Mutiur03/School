// Throwaway: running away on tablets and laptops.
import { test, type Page } from '@playwright/test';
import { LAPTOP, open, PHONE, shot, t, TABLET, type Opts } from '../../support/ra-mock';

test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 6_000, timezoneId: 'Asia/Dhaka' });
const P = '/attendance-double';
const id = (p: Page, s: string) => p.getByTestId(s).first();
const go = async (p: Page, size: { width: number; height: number }, o: Opts = {}, last = '8A') => {
  await open(p, P, size, o);
  for (const c of ['7A', '8B', '8A', last]) {
    await t(id(p, 'att-class-button').click());
    await p.waitForTimeout(350);
    await t(id(p, `att-pick-${c}`).click());
    await p.waitForTimeout(500);
  }
};
const mark = async (p: Page) => {
  await t(id(p, 'ra-card-9-away').click());
  await t(p.getByRole('button', { name: /Roll 19,/ }).click());
};

test('laptop', async ({ page }) => {
  await go(page, LAPTOP);
  await shot(page, 'L2start');
  await mark(page);
  await page.mouse.move(700, 20);
  await shot(page, 'L1marked');
  await t(id(page, 'ra-filter-ran').click());
  await shot(page, 'L1ran');
  await t(id(page, 'ra-filter-absent').click());
  await shot(page, 'L1absent');
  await t(id(page, 'ra-filter-all').click());
  await t(id(page, 'att-recent-7A').click());
  await shot(page, 'L1switch');
  await t(id(page, 'confirm-dialog-cancel').click());
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(800);
  const dbg = () =>
    page.evaluate(
      () =>
        `${document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName} modals=${document.querySelectorAll('[aria-modal="true"]').length}`,
    );
  console.log('DBG after dialog', await dbg());
  await t(page.getByRole('button', { name: /Roll 20,/ }).click());
  await t(page.getByRole('button', { name: /Roll 20,/ }).click());
  console.log('DBG after click', await dbg());
  await page.keyboard.press('Control+Enter');
  await shot(page, 'L3review');
  await t(id(page, 'att-review-save').click());
  await page.waitForTimeout(800);
  await page.setViewportSize(LAPTOP);
  await shot(page, 'L4saved');
  await t(id(page, 'ra-card-9-here').click());
  await shot(page, 'L4undone');
  await t(id(page, 'ra-discard').click());
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press(' ');
  await shot(page, 'L6keys');
});
test.skip('laptop scrolled', async ({ page }) => {
  await go(page, { width: 1366, height: 700 });
  await mark(page);
  await id(page, 'ra-card-30').scrollIntoViewIfNeeded();
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, 900);
  await shot(page, 'L7scroll');
});
test.skip('laptop not taken', async ({ page }) => {
  await go(page, { width: 1440, height: 900 }, {}, '8B');
  await shot(page, 'L5need');
});
for (const s of ['loading', 'error', 'empty'] as const)
  test.skip(`laptop ${s}`, async ({ page }) => {
    await go(page, { width: 1440, height: 900 }, { students: s });
    await page.waitForTimeout(s === 'error' ? 8000 : 0);
    await shot(page, `L8${s}`);
  });
test.skip('laptop long names, one not marked', async ({ page }) => {
  await go(page, { width: 1280, height: 1200 }, { long: true, unmarked: true });
  await shot(page, 'L9long');
});
test.skip('tablet upright', async ({ page }) => {
  await go(page, TABLET);
  await mark(page);
  await shot(page, 'T6marked');
  await page.setViewportSize({ width: 834, height: 1112 });
  await t(page.getByRole('button', { name: 'Review & save' }).click());
  await shot(page, 'T6review');
});
test.skip('tablet on its side, save failed', async ({ page }) => {
  await go(page, { width: 1180, height: 1530 }, { save: 'offline' });
  await mark(page);
  await t(id(page, 'ra-review-open').click());
  await page.waitForTimeout(400);
  await t(id(page, 'att-review-save').click());
  await page.waitForTimeout(2500);
  await shot(page, 'T7failed');
});
test('tablet 768', async ({ page }) => {
  await go(page, { width: 768, height: 1024 }, { unmarked: true });
  await shot(page, 'T768');
});
test.skip('phone', async ({ page }) => {
  await open(page, P, PHONE);
  await t(id(page, 'ra-class-chip').click());
  await page.waitForTimeout(400);
  await t(id(page, 'att-pick-8A').click());
  await page.waitForTimeout(600);
  await t(id(page, 'ra-row-9').click());
  await shot(page, 'P1');
});

test.skip('attendance keys still work', async ({ page }) => {
  await open(page, '/attendance', { width: 1440, height: 900 });
  await t(id(page, 'att-class-button').click());
  await page.waitForTimeout(400);
  await t(id(page, 'att-pick-8B').click());
  await page.waitForTimeout(700);
  await t(id(page, 'att-mark-all').click());
  await page.keyboard.press('Control+Enter');
  await shot(page, 'A1ctrl');
});
