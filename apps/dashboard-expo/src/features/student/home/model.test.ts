import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Exam } from '@/lib/api/exams';
import { homeLine, offCard, publishedFor } from './model';

const exam = (id: number, x: Partial<Exam>): Exam => ({
  id,
  exam_name: `Exam ${id}`,
  exam_year: 2026,
  levels: [8],
  visible: true,
  start_date: '2026-05-01',
  end_date: '2026-05-10',
  result_date: '2026-05-20',
  return_date: null,
  exam_type_id: null,
  is_year_end: false,
  routine: null,
  ...x,
});

describe('student home', () => {
  it('finds the published exams of the student’s own classes, newest first', () => {
    const list = [
      exam(1, {}),
      exam(2, { start_date: '2026-07-01' }),
      exam(3, { start_date: '2026-12-01', visible: false }),
      exam(4, { levels: [9], start_date: '2026-08-01' }),
      exam(5, { exam_year: 2025, levels: [7], start_date: '2025-11-01' }),
      exam(6, { exam_year: 2025, levels: [8], start_date: '2025-11-01' }),
      exam(7, { exam_year: 2027, levels: [9] }),
    ];
    const enrollments = [
      { year: 2025, class: 7 },
      { year: 2026, class: 8 },
      { year: 2027, class: 9 },
    ];
    assert.deepEqual(
      publishedFor(list, enrollments, 2026).map((e) => e.id),
      [2, 1, 5],
    );
  });

  it('says how today is marked', () => {
    const month = { present: 1, absent: 0, ranAway: 0, total: 1, rate: 100 };
    assert.equal(homeLine({ month, today: 'present' }, false), 'You’re marked present today.');
    assert.equal(homeLine({ month, today: null }, true), 'No school today.');
    assert.equal(homeLine({ month, today: null }, false), 'Attendance isn’t marked yet today.');
    assert.equal(homeLine(null, false), 'Welcome back.');
  });

  it('names a holiday or off day and when classes are back', () => {
    const holidays = [
      {
        id: 1,
        title: 'Christmas Day',
        start_date: '2026-12-25',
        end_date: '2026-12-25',
        is_optional: false,
      },
    ];
    assert.deepEqual(offCard('2026-12-25', [5, 6], holidays), {
      title: 'Christmas Day',
      text: 'Classes are back on Sunday.',
    });
    assert.deepEqual(offCard('2026-12-26', [5, 6], holidays), {
      title: 'Saturday is a weekly off day',
      text: 'Classes are back on Sunday.',
    });
    assert.equal(offCard('2026-12-22', [5, 6], holidays), null);
  });
});
