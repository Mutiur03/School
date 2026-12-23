// Throwaway: screenshots of each promotion mockup screen, with the API mocked.
import type { Page, Route } from '@playwright/test';
import { test } from '../../fixtures';

const DIR = 'test-results/shots';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${DIR}/${name}.png` });
};
const json = (r: Route, body: unknown) =>
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

const CLASSES = [6, 7, 8, 9, 10];
const NAMES = ['NUSRAT JAHAN', 'TANVIR AHMED', 'SADIA ISLAM', 'RAKIB HASAN', 'MIM AKTER', 'ARIF HOSSAIN', 'JANNATUL FERDOUS', 'SAKIB AL HASAN', 'FARIHA RAHMAN', 'MEHEDI HASAN'];

const yearOf = (url: string) => Number(/\/(\d{4})(?:\/|$|\?)/.exec(url)?.[1] ?? 2026);

function stats(y: number, missing = false) {
  const promoted = false;
  return {
    year: y, newYear: y + 1,
    promotion: { passed: 520, failed: 26, pending: 4, graduated: 0, total: 550 },
    graduation: { passed: 87, failed: 6, pending: 0, graduated: 0, total: 93 },
    entry_class: 6, final_class: 10, promoted, next_year_enrollments: 0,
    awaiting_roll: 0, unplaced: 0, awaiting_retain: 0,
    promotion_run: null, graduation_run: null,
    result_classes: (missing ? CLASSES.slice(0, 4) : CLASSES).map((c) => ({
      class: c, exam_id: 1, exam_name: 'Annual Exam', result_date: `${y}-12-10`,
      locked: false, students: c === 10 ? 93 : 110, generated: !missing, outdated: 0,
      missing_marks: 0, missing_previous: false,
    })),
    live_fail_counts: {},
    changed: [
      { enrollment_id: 3, student_id: 3, name: NAMES[2], class: 6, section: 'A', roll: 3, status: 'Passed', manual: true, held: false, late_release: false },
      { enrollment_id: 5, student_id: 5, name: NAMES[4], class: 6, section: 'A', roll: 5, status: 'Pending', manual: false, held: true, late_release: false },
    ],
  };
}

function student(i: number, y: number) {
  const status = i === 4 ? 'Pending' : i % 9 === 8 ? 'Failed' : 'Passed';
  return {
    id: i + 1, enrollment_id: i + 1, name: NAMES[i % NAMES.length], roll: i + 1,
    class: 6, section: i % 2 ? 'B' : 'A', status, final_merit: i + 1,
    fail_count: status === 'Failed' ? 3 : i % 3 === 0 ? 1 : 0,
    result_held: i === 4, result_manual: i === 2,
    next_year_roll: status === 'Passed' ? i + 1 : 0,
    next_year_section: status === 'Passed' ? (i % 2 ? 'B' : 'A') : null,
    available: true, has_stipend: false, image: null,
  };
}

function plan(y: number) {
  const students = Array.from({ length: 12 }, (_, i) => ({
    enrollment_id: i + 1, name: NAMES[i % NAMES.length], class: 6 + (i % 4), section: 'A', roll: i + 1,
    status: i % 6 === 5 ? 'Failed' : 'Passed', final_merit: i + 1,
    new_class: i % 6 === 5 ? 6 + (i % 4) : 7 + (i % 4), new_section: 'A', new_roll: i + 1, locked: false,
  }));
  return {
    year: y, newYear: y + 1, students,
    skipped_students: [{ enrollment_id: 5, name: NAMES[4], class: 6, section: 'A', roll: 5, reason: 'held' }],
    summary: {
      total: 550, passed_promoted: 520, failed_retained: 26, awaiting_roll: 0,
      entry_admissions: false, entry_class: 6, final_class: 10, skipped: 4,
      sections: {}, existing_next_year_enrollments: 0, subjects_will_clone: true,
    },
  };
}

async function mock(page: Page, opts: { missing?: boolean } = {}) {
  await page.route('**/api/school', async (r) => {
    const res = await r.fetch();
    const body = await res.json().catch(() => ({}));
    await json(r, { ...body, classes: CLASSES.map((c) => ({ class: c, sections: ['A', 'B'] })) });
  });
  await page.route('**/api/exams', (r) =>
    r.request().method() === 'GET'
      ? json(r, [2025, 2026, 2027].flatMap((y, k) => [{
          id: 1 + k, exam_name: 'Annual Exam', exam_year: y,
          levels: opts.missing ? [6, 7, 8, 9] : CLASSES, visible: true,
          start_date: `${y}-11-20`, end_date: `${y}-12-05`, result_date: `${y}-12-10`,
          exam_type_id: 1, is_year_end: true, routine: null,
        }, {
          id: 10 + k, exam_name: 'Half Yearly', exam_year: y, levels: CLASSES, visible: true,
          start_date: `${y}-06-01`, end_date: `${y}-06-10`, result_date: `${y}-06-20`,
          exam_type_id: 2, is_year_end: false, routine: null,
        }]))
      : r.continue(),
  );
  await page.route(/\/api\/promotions\/\d{4}\/stats/, (r) => json(r, stats(yearOf(r.request().url()), opts.missing)));
  await page.route(/\/api\/promotions\/\d{4}\/pass-rules/, (r) =>
    json(r, CLASSES.map((c) => ({ class: c, max_failed: 2 }))),
  );
  await page.route(/\/api\/promotions\/\d{4}\/plan/, (r) => json(r, plan(yearOf(r.request().url()))));
  await page.route(/\/api\/students(\?|$)/, (r) => {
    const u = new URL(r.request().url());
    const y = Number(u.searchParams.get('year') ?? 2026);
    const res = u.searchParams.get('result');
    let rows = Array.from({ length: 643 }, (_, i) => student(i, y));
    if (res === 'Passed') rows = rows.filter((s) => s.status === 'Passed');
    if (res === 'Failed') rows = rows.filter((s) => s.status === 'Failed');
    if (res === 'Pending') rows = rows.filter((s) => s.status === 'Pending');
    if (res === 'Held') rows = rows.filter((s) => s.result_held);
    if (res === 'Changed') rows = rows.filter((s) => s.result_held || s.result_manual);
    const page1 = rows.slice(0, 50);
    return json(r, {
      data: page1,
      meta: { total: 643, filtered: rows.length, page: 1, limit: 50, totalPages: Math.ceil(rows.length / 50),
        availableClasses: CLASSES, availableSections: ['A', 'B'], availableFourthSubjects: [] },
    });
  });
}

const open = async (page: Page, opts?: { missing?: boolean }) => {
  await mock(page, opts);
  await page.goto('/promotion');
  await page.getByText(NAMES[0]!, { exact: true }).first().waitFor({ state: 'attached', timeout: 45_000 }).catch(() => {});
  await page.waitForTimeout(1500);
};

const log = (k: string, v: unknown) => console.log(`==LOG ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const heads = (page: Page) => page.getByTestId('final-preview-head').allTextContents();
const order = (page: Page) =>
  page.locator('[data-testid^="final-title-"]').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-testid')!.slice(12)}=${(e as HTMLInputElement).value}`));
const capture = async (page: Page) => {
  const urls: string[] = [];
  await page.route(/\/api\/promotions\/\d{4}\/final-result/, async (r) => {
    urls.push(decodeURIComponent(r.request().url()));
    await new Promise((res) => setTimeout(res, 1200));
    await r.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' });
  });
  return urls;
};
const edit = async (page: Page) => {
  await page.getByTestId('final-title-rank').fill('Position');
  await page.getByTestId('final-title-roll').fill('Section and Roll');
  for (let i = 0; i < 8; i++) await page.getByLabel('Move Rank down').click();
  await page.getByTestId('final-eye-fails').click();
};
const drag = async (page: Page, from: string, to: string, drop = true) => {
  const a = (await page.getByTestId(`final-grip-${from}`).boundingBox())!;
  const b = (await page.getByTestId(`final-grip-${to}`).boundingBox())!;
  await page.mouse.move(a.x + 20, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + 20, b.y + 20, { steps: 12 });
  if (drop) await page.mouse.up();
};

test.describe('laptop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test('laptop', async ({ adminPage: page }) => {
    test.setTimeout(240_000);
    page.on('pageerror', (e) => log('pageerror', e.message));
    await open(page);
    const urls = await capture(page);
    await page.getByTestId('promotion-download').first().click();
    await shot(page, 'laptop-1-menu');
    await page.getByTestId('promotion-final-result').click();
    await shot(page, 'laptop-2-default');
    log('default', await order(page));
    await edit(page);
    await shot(page, 'laptop-3-edited');
    log('edited heads', await heads(page));
    await page.getByRole('tab', { name: /Class Ten/ }).click();
    await shot(page, 'laptop-4-classten');
    log('ten heads', await heads(page));
    await drag(page, 'rank', 'name');
    log('dragged rank to top', await order(page));
    await page.getByTestId('final-reset').click();
    log('reset', await order(page));
    await page.getByTestId('final-reset').click();
    log('undo reset', await order(page));
    await page.getByTestId('final-title-name').fill('শিক্ষার্থীর নাম');
    await shot(page, 'laptop-5-bangla');
    await page.getByTestId('final-download').click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${DIR}/laptop-6-preparing.png` });
    await page.getByTestId('final-result-dialog').waitFor({ state: 'detached', timeout: 15_000 }).catch(() => log('dialog', 'still open'));
    log('url', urls);
    await open(page);
    await page.getByTestId('promotion-download').first().click();
    await page.getByTestId('promotion-final-result').click();
    await page.waitForTimeout(600);
    log('remembered', await order(page));
    await page.getByTestId('final-title-gpa').fill('Typed then cancelled');
    await page.getByText('Cancel', { exact: true }).click();
    await page.waitForTimeout(600);
    await page.getByTestId('promotion-download').first().click();
    await page.getByTestId('promotion-final-result').click();
    await page.waitForTimeout(600);
    log('after cancel', await order(page));
    await page.getByTestId('final-reset').click();
    await page.getByTestId('final-download').click();
    await page.waitForTimeout(2500);
    log('default url', urls.at(-1));
  });
});
test.describe('small laptop', () => {
  test.use({ viewport: { width: 1366, height: 700 } });
  test('small', async ({ adminPage: page }) => {
    await open(page);
    await page.getByTestId('promotion-download').first().click();
    await page.getByTestId('promotion-final-result').click();
    await shot(page, 'small-1-default');
  });
});
test.describe('tablet', () => {
  test.use({ viewport: { width: 834, height: 1112 } });
  test('tablet', async ({ adminPage: page }) => {
    await open(page);
    await page.getByTestId('promotion-download').first().click();
    await page.getByTestId('promotion-final-result').click();
    await page.waitForTimeout(600);
    await drag(page, 'rank', 'roll', false);
    await shot(page, 'tablet-1-dragging');
    await page.mouse.up();
    await shot(page, 'tablet-2-dropped');
    log('tablet', await order(page));
  });
});
test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test('phone', async ({ adminPage: page }) => {
    test.setTimeout(240_000);
    page.on('pageerror', (e) => log('pageerror', e.message));
    await open(page);
    await page.getByTestId('promotion-more').first().click();
    await shot(page, 'phone-1-menu');
    await page.getByTestId('promotion-final-result').click();
    await page.waitForTimeout(600);
    await edit(page);
    await shot(page, 'phone-2-columns');
    await page.getByRole('tab', { name: 'Preview' }).click();
    await shot(page, 'phone-3-preview');
    await page.getByRole('tab', { name: 'Columns' }).click();
    // Touch drag through the browser's own touch events.
    const cdp = await page.context().newCDPSession(page);
    const a = (await page.getByTestId('final-grip-rank').boundingBox())!;
    const b = (await page.getByTestId('final-grip-name').boundingBox())!;
    const pt = (y: number) => [{ x: a.x + 20, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(a.y + 20) });
    for (let i = 1; i <= 12; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(a.y + 20 + ((b.y - a.y) * i) / 12) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
    log('touch drag', await order(page));
    await page.getByTestId('final-reset').click();
    await page.getByTestId('final-title-gpa').fill('');
    await page.getByTestId('final-title-roll').fill('Roll');
    await page.getByTestId('final-title-new_roll').fill('Roll');
    await page.getByTestId('final-title-new_roll').blur();
    await shot(page, 'phone-4-checks');
    await page.getByTestId('final-reset').click();
    for (const k of ['rank', 'roll', 'total', 'gpa', 'fails', 'next_class', 'new_roll', 'result']) await page.getByTestId(`final-eye-${k}`).click();
    await shot(page, 'phone-5-last');
    log('last eye disabled', await page.getByTestId('final-eye-name').getAttribute('aria-disabled'));
  });
});
