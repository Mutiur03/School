import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PromotionPlan, PromotionStats } from '@/lib/api';
import {
  classesReady,
  giveRollsConfirm,
  graduateLine,
  notReadyReason,
  pageSubtitle,
  passRulesSummary,
  planByClass,
  promoteLine,
  resultChips,
} from './model';

const tally = (passed: number, failed: number, pending: number, graduated = 0) => ({
  passed,
  failed,
  pending,
  graduated,
  total: passed + failed + pending + graduated,
});
const stats = (o: Partial<PromotionStats> = {}) =>
  ({
    year: 2026,
    newYear: 2027,
    promotion: tally(498, 23, 4),
    graduation: tally(109, 9, 0),
    entry_class: 6,
    final_class: 10,
    promoted: false,
    next_year_enrollments: 0,
    awaiting_roll: 0,
    unplaced: 0,
    awaiting_retain: 0,
    graduated: false,
    promotion_run: null,
    graduation_run: null,
    result_classes: [],
    live_fail_counts: {},
    changed: [
      { enrollment_id: 1, held: true, manual: false, late_release: false },
      { enrollment_id: 2, held: false, manual: true, late_release: false },
    ],
    ...o,
  }) as unknown as PromotionStats;

describe('promotion page', () => {
  it('chips count the whole session', () => {
    assert.deepEqual(
      resultChips(stats()).map((c) => `${c.label} ${c.count}`),
      ['All 643', 'Passed 607', 'Failed 32', 'Pending 4', 'Held 1', 'Changed by hand 2'],
    );
  });

  it('subtitle and step lines follow the session state', () => {
    assert.equal(
      pageSubtitle(stats(), 2026),
      'Session 2026 · 643 students · results ready, not promoted yet',
    );
    assert.equal(
      promoteLine(stats()),
      '498 move up · 23 stay in class · 4 left out (held or no result)',
    );
    assert.equal(graduateLine(stats(), 2027), '109 passed get SSC batch 2027 · 9 failed are held');
  });

  it('plan by class: moves, sections, stays and who is left out', () => {
    const row = (c: number, nc: number, sec: string, roll: number | null) => ({
      enrollment_id: 0,
      name: '',
      class: c,
      section: 'A',
      roll: 1,
      status: nc > c ? 'Passed' : 'Failed',
      final_merit: 1,
      new_class: nc,
      new_section: sec,
      new_roll: roll,
      locked: false,
    });
    const plan = {
      students: [row(6, 7, 'A', 1), row(6, 7, 'B', 1), row(6, 7, 'A', 2), row(6, 6, 'A', null)],
      skipped_students: [
        { class: 6, reason: 'held' },
        { class: 7, reason: 'no_result' },
      ],
    } as unknown as PromotionPlan;
    assert.deepEqual(planByClass(plan), [
      { from: 6, to: 7, up: 3, sections: 'A 2 · B 1', stay: 1, leftOut: '1 held', waitRoll: 1 },
      { from: 7, to: 8, up: 0, sections: '', stay: 0, leftOut: '1 no result', waitRoll: 0 },
    ]);
  });
});

describe('passRulesSummary', () => {
  it('joins classes in a row with the same limit', () => {
    const rules = [6, 7, 8, 9].map((c) => ({ class: c, max_failed: 2 }));
    assert.equal(passRulesSummary([...rules, { class: 10, max_failed: 0 }]), '6–9: 2 · 10: 0');
    assert.equal(passRulesSummary([{ class: 6, max_failed: 1 }]), '6: 1');
  });
});

describe('give rolls confirm', () => {
  it('says who, which class and year, and to import admissions first', () => {
    const c = giveRollsConfirm(3, 'Class Six', 2026);
    assert.equal(c.title, 'Give 2027 rolls to 3 failed students?');
    assert.match(c.message, /imported all 2027 Class Six admissions/);
    assert.match(giveRollsConfirm(1, 'Class Six', 2026).title, /1 failed student\?/);
  });
});

describe('final result readiness', () => {
  const cls = (o: object) =>
    stats({
      result_classes: [
        { class: 6, generated: true, students: 30, outdated: 0, locked: false },
        { class: 7, generated: false, students: 30, outdated: 0, locked: false, ...o },
      ],
    } as unknown as Partial<PromotionStats>);

  it('waits for classes that are not generated', () => {
    assert.equal(classesReady(cls({})), false);
    assert.match(notReadyReason(cls({})) ?? '', /^class 7 not generated yet/);
  });

  it('does not wait for a class whose students are all withheld', () => {
    assert.equal(classesReady(cls({ students: 0 })), true);
    assert.equal(notReadyReason(cls({ students: 0 })), null);
  });
});
