// Throwaway: navbar title and content edge of each redesigned page, plus screenshots.
import { test } from '../../fixtures';

const DIR = 'test-results/shots';
test.describe.configure({ retries: 0 });
const PAGES = [
  '/',
  '/students',
  '/teachers',
  '/staff',
  '/subjects',
  '/exams',
  '/marks',
  '/results',
  '/promotion',
  '/notices',
  '/sms',
  '/holidays',
  '/events',
  '/settings',
  '/attendance',
];

for (const [p, w, h] of [
  ['laptop', 1440, 1000],
  ['small', 1100, 900],
  ['tablet', 834, 1112],
  ['phone', 390, 844],
] as const) {
  test.describe(p, () => {
    test.use({ viewport: { width: w, height: h } });
    test(`${p} gaps`, async ({ adminPage: page }) => {
      test.setTimeout(600_000);
      for (const path of PAGES) {
        await page.goto(path);
        await page
          .getByTestId('navbar')
          .first()
          .waitFor({ timeout: 45_000 })
          .catch(() => {});
        await page.waitForTimeout(2500);
        const nav = page.getByTestId('navbar').first();
        const title = (await nav.innerText().catch(() => '?')).replace(/\s+/g, ' ').slice(0, 80);
        const nb = await nav.boundingBox().catch(() => null);
        const hd = await page
          .getByRole('heading')
          .first()
          .boundingBox({ timeout: 3000 })
          .catch(() => null);
        console.log(
          `MEASURE ${p} ${path} | navbar="${title}" | edge=${hd && nb ? Math.round(hd.x - nb.x) : 'n/a'}`,
        );
        if (p !== 'small')
          await page
            .screenshot({ path: `${DIR}/${p}${path.replace(/\//g, '-') || '-home'}.png` })
            .catch(() => {});
      }
    });
  });
}
