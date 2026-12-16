/** Exam stage from dates, marks progress and the short labels on the exams page. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Exam } from '@/lib/api';
import {
  bumpYear,
  classSpan,
  daysBetween,
  examRange,
  examStage,
  progressView,
  yearPos,
} from './stage';

const exam = (o: Partial<Exam> = {}): Exam => ({
  id: 1,
  exam_name: 'Annual',
  exam_year: 2026,
  levels: [6, 7, 8],
  visible: false,
  start_date: '2026-11-20',
  end_date: '2026-12-08',
  result_date: '2026-12-28',
  return_date: null,
  exam_type_id: 5,
  is_year_end: true,
  routine: null,
  ...o,
});

describe('exam stage', () => {
  it('counts days to the start', () => {
    assert.equal(examStage(exam(), '2026-11-19').note, 'Starts tomorrow');
    const s = examStage(exam(), '2026-11-10');
    assert.equal(s.k, 'upcoming');
    assert.equal(s.note, 'Starts in 10 days');
  });
  it('is running from the first to the last day', () => {
    const s = examStage(exam(), '2026-11-20');
    assert.equal(s.k, 'running');
    assert.equal(s.note, 'Day 1 of 19');
    assert.equal(examStage(exam(), '2026-12-08').note, 'Day 19 of 19');
  });
  it('waits for marks until published', () => {
    assert.equal(examStage(exam(), '2026-12-16').note, 'Result date in 12 days');
    assert.equal(examStage(exam(), '2026-12-28').note, 'Result date is today');
    assert.equal(examStage(exam(), '2027-01-02').note, 'Result date was 28 Dec');
    const p = examStage(exam({ visible: true }), '2027-01-02');
    assert.equal(p.k, 'published');
    assert.equal(p.note, 'Results out since 28 Dec');
  });
});

describe('labels', () => {
  it('formats ranges and class spans', () => {
    assert.equal(examRange(exam()), '20 Nov – 8 Dec');
    assert.equal(examRange(exam({ end_date: '2027-01-04' })), '20 Nov – 4 Jan 2027');
    const short = (c: number) => ({ 6: 'Six', 7: 'Seven', 8: 'Eight', 10: 'Ten' })[c] ?? String(c);
    assert.equal(classSpan([8, 6, 7], short), 'Six to Eight');
    assert.equal(classSpan([10], short), 'Ten only');
    assert.equal(classSpan([6, 8], short), 'Six, Eight');
  });
  it('moves dates a year on', () => {
    assert.equal(bumpYear('2026-03-02'), '2027-03-02');
    assert.equal(bumpYear('2024-02-29'), '2025-02-28');
    assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
    assert.equal(yearPos('2026-01-01', 2026), 0);
    assert.equal(yearPos('2027-03-01', 2026), 100);
  });
});

describe('progress', () => {
  it('sums classes and lists the short ones', () => {
    const p = progressView([6, 7, 9], {
      marks: 500,
      classes: [
        { class: 6, students: 44, complete: 44 },
        { class: 7, students: 40, complete: 30 },
      ],
    });
    assert.equal(p.done, 74);
    assert.equal(p.all, 84);
    assert.equal(p.pct, 88);
    assert.deepEqual(
      p.short.map((r) => r.cls),
      [7],
    );
    assert.equal(p.complete, false);
    assert.equal(progressView([6], undefined).none, true);
  });
});
