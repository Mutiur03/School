// Throwaway: screenshots of each subjects mockup screen, uploaded as a CI artifact.
import type { Page } from '@playwright/test';
import { test } from '../../fixtures';

const DIR = 'test-results/shots';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${DIR}/${name}.png` });
};
const open = async (page: Page) => {
  await page.goto('/subjects');
  await page.getByText('Physics', { exact: true }).first().waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
  await page.getByTestId('subject-class-9').first().click();
  await page.getByText('Physics', { exact: true }).first().waitFor();
};
const closeAll = async (page: Page) => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
};
const formShots = async (page: Page, p: string) => {
  await page.getByTestId('add-subject').first().click();
  await page.getByTestId('subject-form').waitFor();
  await shot(page, `${p}-add`);
  await page.getByTestId('subject-scheme-parts').click();
  await page.getByTestId('subject-group-Science').last().click().catch(() => {});
  const fields: [string, string][] = [
    ['CQ full marks', '50'], ['CQ pass marks', '17'], ['MCQ full marks', '25'],
    ['MCQ pass marks', '30'], ['Practical full marks', '25'], ['Practical pass marks', '8'],
  ];
  for (const [l, v] of fields) await page.getByLabel(l, { exact: true }).fill(v).catch(() => {});
  await page.getByTestId('subject-submit').click();
  await shot(page, `${p}-adderr`);
  await closeAll(page);
};
const states = async (page: Page, p: string) => {
  await page.getByTestId('subject-year-2027').first().click();
  await shot(page, `${p}-empty`);
  await page.getByText('Copy 2026 subjects').first().click();
  await shot(page, `${p}-copy`);
  await closeAll(page);
  await page.route('**/api/subjects', (r) => r.fulfill({ status: 500, body: '{}' }));
  await page.reload();
  await page.getByTestId('subjects-retry').first().waitFor({ timeout: 30_000 }).catch(() => {});
  await shot(page, `${p}-error`);
  await page.unroute('**/api/subjects');
  await page.route('**/api/subjects', async (r) => {
    await new Promise((res) => setTimeout(res, 15_000));
    await r.continue().catch(() => {});
  });
  await page.reload();
  await page.waitForTimeout(2500);
  await shot(page, `${p}-loading`);
  await page.unroute('**/api/subjects');
};

const wide = (p: string, width: number, height: number) =>
  test.describe(p, () => {
    test.use({ viewport: { width, height } });
    test(`${p} screens`, async ({ adminPage: page }) => {
      test.setTimeout(240_000);
      await open(page);
      await shot(page, `${p}-list`);
      await page.getByTestId('subject-group-Science').first().click();
      await shot(page, `${p}-science`);
      await page.getByTestId('subject-group-all').first().click();
      if (width < 1024) {
        await page.getByText('Physics', { exact: true }).first().click();
        await shot(page, `${p}-subject`);
        await closeAll(page);
      } else {
        await page.getByText('Physics', { exact: true }).first().click();
        await shot(page, `${p}-edit`);
        await closeAll(page);
        await page.getByRole('button', { name: 'Delete Bangla', exact: true }).first().click();
        await shot(page, `${p}-delmain`);
        await closeAll(page);
        await page.getByRole('button', { name: 'Delete Physics', exact: true }).first().click();
        await shot(page, `${p}-delete`);
        await closeAll(page);
        await page.getByTestId('subjects-excel').click();
        await shot(page, `${p}-menu`);
        await closeAll(page);
      }
      await page.getByTestId('subject-class-6').first().click();
      await shot(page, `${p}-six`);
      await page.getByTestId('subject-class-7').first().click();
      await shot(page, `${p}-emptyclass`);
      await page.getByTestId('subject-class-9').first().click();
      await formShots(page, p);
      await states(page, p);
    });
  });

wide('laptop', 1440, 900);
wide('tabletL', 1180, 820);
wide('tabletP', 820, 1180);

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('phone screens', async ({ adminPage: page }) => {
    test.setTimeout(240_000);
    await open(page);
    await shot(page, 'phone-list');
    await page.getByTestId('subject-group-Science').first().click();
    await shot(page, 'phone-science');
    await page.getByTestId('subject-group-all').first().click();
    await page.getByText('Physics', { exact: true }).first().click();
    await shot(page, 'phone-subject');
    await page.getByTestId('subject-delete').click();
    await shot(page, 'phone-delete');
    await closeAll(page);
    await open(page);
    await page.getByText('Physics', { exact: true }).first().click();
    await page.getByTestId('subject-edit').click();
    await page.setViewportSize({ width: 390, height: 1160 });
    await shot(page, 'phone-edit');
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await page.getByText('Bangla', { exact: true }).first().click();
    await shot(page, 'phone-mainsubject');
    await page.getByTestId('subject-delete').click();
    await shot(page, 'phone-delmain');
    await open(page);
    await page.getByTestId('subjects-more').click();
    await shot(page, 'phone-menu');
    await open(page);
    await page.getByTestId('subject-class-6').first().click();
    await shot(page, 'phone-six');
    await page.getByTestId('subject-class-7').first().click();
    await shot(page, 'phone-emptyclass');
    await page.getByTestId('subject-class-9').first().click();
    await page.setViewportSize({ width: 390, height: 1160 });
    await formShots(page, 'phone');
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await states(page, 'phone');
    await page.reload();
    await page.getByTestId('subject-year-2027').first().click();
    await page.getByText('Copy 2026 subjects').first().click();
    await page.getByTestId('subjects-copy-confirm').getByText('Copy', { exact: false }).last().click();
    await page.waitForTimeout(800);
    await shot(page, 'phone-copied');
  });
});
