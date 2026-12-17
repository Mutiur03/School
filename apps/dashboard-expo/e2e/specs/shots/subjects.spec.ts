// Throwaway: phone screenshots of the add subject form.
import type { Page } from '@playwright/test';
import { test } from '../../fixtures';

const DIR = 'test-results/shots';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${DIR}/${name}.png` });
};
for (const [p, w, h] of [['phone360', 360, 780], ['phone393', 393, 852]] as const) {
  test.describe(p, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
    test(`${p} form`, async ({ adminPage: page }) => {
      test.setTimeout(180_000);
      await page.goto('/subjects');
      await page.getByTestId('subject-class-9').first().waitFor({ timeout: 30_000 }).catch(() => {});
      await page.getByTestId('subject-class-9').first().click().catch(() => {});
      await page.getByTestId('add-subject').first().click();
      await page.getByTestId('subject-form').waitFor();
      await shot(page, `${p}-add`);
      await page.getByTestId('subject-full_mark').first().scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, `${p}-add-marks`);
      await page.getByTestId('subject-scheme-parts').click();
      await shot(page, `${p}-parts`);
    });
  });
}
