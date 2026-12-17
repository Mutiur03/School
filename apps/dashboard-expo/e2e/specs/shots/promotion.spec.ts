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

for (const [p, w, h] of [['laptop', 1440, 1200], ['tablet', 834, 1260]] as const) {
  test.describe(p, () => {
    test.use({ viewport: { width: w, height: h } });
    test(`${p} screens`, async ({ adminPage: page }) => {
      test.setTimeout(240_000);
      await open(page);
      await shot(page, `${p}-main`);
      await page.screenshot({ path: `${DIR}/${p}-full.png`, fullPage: true });
      await page.getByLabel(/^Result of .*Change$/).first().click();
      await shot(page, `${p}-resultmenu`);
      await page.keyboard.press('Escape');
      await page.getByTestId('promotion-chip-Failed').first().click();
      await shot(page, `${p}-failed`);
      await page.getByTestId('promotion-download').first().click().catch(() => {});
      await shot(page, `${p}-download`);
      await page.keyboard.press('Escape');
      await page.getByTestId('review-promote').first().click();
      await page.getByTestId('confirm-promote').first().waitFor().catch(() => {});
      await shot(page, `${p}-preview`);
      await page.getByTestId('promotion-show-moves').first().click().catch(() => {});
      await shot(page, `${p}-preview-moves`);
      await page.keyboard.press('Escape');
      await open(page, { missing: true });
      await shot(page, `${p}-notready`);
    });
  });
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('phone screens', async ({ adminPage: page }) => {
    test.setTimeout(240_000);
    await open(page);
    await shot(page, 'phone-main');
    await page.getByTestId('review-promote').first().click();
    await page.getByTestId('confirm-promote').first().waitFor().catch(() => {});
    await shot(page, 'phone-preview');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await page.getByTestId('promotion-more').first().click().catch(() => {});
    await shot(page, 'phone-menu');
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Students' }).first().click().catch(async () => {
      await page.getByText('Students', { exact: true }).first().click();
    });
    await shot(page, 'phone-students');
    await page.getByLabel(/, (Passed|Failed|Pending|Held)\. Open$/).first().click();
    await shot(page, 'phone-sheet');
    await page.keyboard.press('Escape');
    await open(page, { missing: true });
    await shot(page, 'phone-notready');
  });
});
