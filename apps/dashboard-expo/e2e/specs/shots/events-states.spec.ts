// Throwaway: screenshots of each holidays and events mockup screen, with the API mocked.
import type { Page, Route } from '@playwright/test';
import { test } from '../../fixtures';

const DIR = 'test-results/shots';
test.describe.configure({ retries: 0 });
test.use({ actionTimeout: 8_000 });
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${DIR}/${name}.png`, timeout: 15_000 }).catch((e) => console.log('SHOTFAIL', name, String(e).slice(0, 200)));
};
const t = (p: Promise<unknown>) => p.catch((e) => console.log('STEPFAIL', String(e).slice(0, 200)));
const json = (r: Route, body: unknown) =>
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

// 1x1 light blue PNG, stretched as a stand-in photo.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPc/v9/PQAI1gN5mcd2ZAAAAABJRU5ErkJggg==',
  'base64',
);
const PHOTO = 'https://shots.example.com/photo.png';

const HOL = [
  ['Shab-e-Barat', '2026-02-04', '2026-02-04', '', true],
  ['Shaheed Day', '2026-02-21', '2026-02-21', 'International Mother Language Day', false],
  ['Eid-ul-Fitr vacation', '2026-03-17', '2026-03-25', 'Govt. notice 14/2026', true],
  ['Independence Day', '2026-03-26', '2026-03-26', '', false],
  ['Pohela Boishakh', '2026-04-14', '2026-04-14', 'Bangla New Year', false],
  ['May Day', '2026-05-01', '2026-05-01', '', false],
  ['Eid-ul-Adha vacation', '2026-05-24', '2026-06-04', '', true],
  ['Ashura', '2026-06-26', '2026-06-26', '', true],
  ['Durga Puja', '2026-10-20', '2026-10-21', '', false],
  ['Victory Day', '2026-12-16', '2026-12-16', '', false],
  ['Winter vacation', '2026-12-20', '2026-12-31', 'Classes start 1 Jan', false],
  ['Christmas Day', '2026-12-25', '2026-12-25', '', false],
] as const;

const EV = [
  ['Annual prize giving', '2026-12-24', 'School hall', 'Prizes for the 2026 board and class toppers. Guardians are invited.', true, true],
  ['Textbook festival', '2027-01-01', 'School field', 'New books for every class, 9 AM.', false, true],
  ['Annual sports day', '2027-01-14', 'School field', 'Heats on the 13th.', true, false],
  ['Victory Day programme', '2026-12-16', 'School field', 'Flag hoisting and cultural show.', true, false],
  ['Science fair', '2026-11-20', 'Science lab', 'Class 6 to 10 projects.', true, true],
  ['Teachers’ Day', '2026-10-05', 'School hall', '', false, false],
  ['Inter-house debate', '2026-09-10', 'Library', 'Final round.', true, false],
] as const;

function events() {
  const rows: { id: number; title: string; date: string; location: string; details: string; image: string | null; file: string | null }[] = EV.map(([title, date, location, details, p, f], i) => ({
    id: i + 1, title, date, location, details, image: p ? PHOTO : null, file: f ? 'events/notice.pdf' : null,
  }));
  // 37 more past events (41 past in all) so Past pages.
  for (let i = 0; i < 37; i++) {
    const m = 1 + (i % 8);
    rows.push({
      id: 100 + i, title: `Class programme ${i + 1}`, date: `2026-${String(m).padStart(2, '0')}-${String(3 + (i % 20)).padStart(2, '0')}`,
      location: 'School hall', details: 'Guardians welcome.', image: null, file: null,
    });
  }
  return rows;
}

async function mock(page: Page) {
  await page.route('https://shots.example.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route(/\/api\/holidays(\?|$)/, (r) =>
    r.request().method() === 'GET'
      ? json(r, HOL.map(([title, start_date, end_date, description, is_optional], i) => ({
          id: i + 1, title, start_date, end_date, description, is_optional,
        })))
      : r.continue(),
  );
  await page.route(/\/api\/events(\?|$)/, (r) => (r.request().method() === 'GET' ? json(r, events()) : r.continue()));
}

const go = async (page: Page, path: string, wait: string) => {
  await mock(page);
  await page.goto(path);
  await page.getByText(wait).first().waitFor({ state: 'attached', timeout: 45_000 }).catch(() => {});
  await page.waitForTimeout(1500);

// Events states: loading (never answers), none, only past, only upcoming, search with no match.
type Mode = 'loading' | 'none' | 'past' | 'upcoming' | 'all';
async function mockEv(page: Page, mode: Mode) {
  await page.route('https://shots.example.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route(/\/api\/events(\?|$)/, (r) => {
    if (r.request().method() !== 'GET') return r.continue();
    if (mode === 'loading') return new Promise<void>(() => {});
    const all = events();
    const today = '2026-12-18';
    const rows = mode === 'none' ? [] : mode === 'past' ? all.filter((e) => e.date < today) : mode === 'upcoming' ? all.filter((e) => e.date >= today) : all;
    return json(r, rows);
  });
}
const ev = async (page: Page, mode: Mode) => {
  await mockEv(page, mode);
  await page.goto('/events');
  await page.getByText('Events').first().waitFor({ state: 'attached', timeout: 45_000 }).catch(() => {});
  await page.waitForTimeout(3000);
};

for (const [p, w, h] of [['laptop', 1440, 1000], ['tablet', 834, 1112], ['phone', 390, 844]] as const) {
  test.describe(p, () => {
    test.use({ viewport: { width: w, height: h } });
    for (const mode of ['loading', 'none', 'past', 'upcoming', 'all'] as const) {
      test(`${p} events ${mode}`, async ({ adminPage: page }) => {
        test.setTimeout(120_000);
        await ev(page, mode);
        if (mode === 'upcoming') await t(page.getByTestId('events-tab-past').first().click());
        if (mode === 'all') {
          if (p === 'phone') await t(page.getByTestId('events-search-toggle').first().click());
          await t(page.getByTestId('events-tab-all').first().click());
          await t(page.getByTestId('events-search').first().fill('picnic'));
        }
        await shot(page, `${p}-events-${mode}`);
        if (mode === 'all') {
          await t(page.getByTestId('events-clear-search').first().click());
          await shot(page, `${p}-events-cleared`);
        }
      });
    }
  });
}
