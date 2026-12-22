import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ClassMarksRow, Exam, RosterStudent, Subject } from '@/lib/api';
import {
  comingUp,
  currentExam,
  homeLine,
  levelsText,
  marksFilters,
  marksLine,
  marksProgress,
  offToday,
  resultsFilters,
  smsText,
} from './model';

const T = '2026-12-22'; // Tuesday
const exam = (p: Partial<Exam>): Exam => ({
  id: 1,
  exam_name: 'Annual Exam',
  exam_year: 2026,
  levels: [6, 7, 8, 9],
  visible: false,
  start_date: '2026-12-01',
  end_date: '2026-12-15',
  result_date: '2026-12-28',
  return_date: null,
  exam_type_id: null,
  is_year_end: true,
  routine: null,
  ...p,
});

describe('marks on the class cards', () => {
  it('follows the latest started exam of the class until its results are out', () => {
    const half = exam({ id: 2, exam_name: 'Half Yearly', start_date: '2026-06-01' });
    assert.equal(currentExam([exam({}), half], 2026, 8, T)?.exam_name, 'Annual Exam');
    assert.equal(currentExam([exam({}), half], 2026, 8, '2026-07-01')?.exam_name, 'Half Yearly');
    assert.equal(currentExam([exam({ visible: true }), half], 2026, 8, T), null);
    assert.equal(currentExam([exam({})], 2026, 10, T), null);
  });

  it('counts subjects with every mark in, skipping those nobody takes', () => {
    const subject = (id: number, group: string | null = null) =>
      ({
        id,
        name: `S${id}`,
        class: 9,
        year: 2026,
        subject_type: 'single',
        marking_scheme: 'TOTAL',
        full_mark: 100,
        group,
      }) as unknown as Subject;
    const st = (id: number): RosterStudent => ({
      student_id: id,
      name: `N${id}`,
      roll: id,
      class: 9,
      section: 'Science',
      group: 'Science',
    });
    const row = (id: number, subjects: number[]) =>
      ({
        ...st(id),
        marks: subjects.map((s) => ({ subject_id: s, marks: 50 })),
      }) as unknown as ClassMarksRow;
    const m = marksProgress({
      exam: exam({}),
      cls: 9,
      year: 2026,
      subjects: [subject(1), subject(2), subject(3, 'Humanities')],
      students: [st(1), st(2)],
      rows: [row(1, [1, 2]), row(2, [1])],
    });
    assert.deepEqual(m, {
      exam: 'Annual Exam',
      year: 2026,
      done: 1,
      total: 2,
      resultDate: '2026-12-28',
      nextSubjectId: 2,
    });
    assert.equal(marksLine(m!, T), '1 of 2 subjects is in · results on 28 Dec');
    assert.equal(marksLine({ ...m!, done: 2 }, T), 'All 2 subjects are in');
    assert.deepEqual(JSON.parse(marksFilters({ cls: 9, section: 'Science' }, m!)), {
      year: 2026,
      examName: 'Annual Exam',
      cls: 9,
      section: 'Science',
      subjectId: 2,
    });
  });

  it('moves Results to the class and keeps this year’s exam', () => {
    const c = { cls: 8, section: 'A' };
    const saved = JSON.stringify({ year: 2026, exam: 'Half Yearly', cls: 9, group: 'Science' });
    assert.deepEqual(JSON.parse(resultsFilters(c, 2026, saved)), {
      year: 2026,
      exam: 'Half Yearly',
      cls: 8,
      section: 'A',
      group: '',
    });
    assert.equal(JSON.parse(resultsFilters(c, 2026, 'not json')).exam, '');
  });
});

describe('teacher home text', () => {
  const c = (cls: number, section: string, done: boolean) => ({ cls, section, done });
  it('says what is left to take', () => {
    assert.equal(
      homeLine([c(8, 'A', false), c(9, 'Science', true)], false),
      'Attendance is still to take for Class Eight A.',
    );
    assert.equal(
      homeLine([c(8, 'A', true), c(9, 'Science', true)], false),
      'Attendance is in for both your classes.',
    );
    assert.equal(homeLine([c(0, '', true)], false), 'Attendance is in for KG.');
    assert.equal(homeLine([c(8, 'A', false)], true), 'No classes today.');
    assert.equal(homeLine([], false), 'Welcome back.');
  });
  it('sums up texts', () => {
    const s = (successful: number, pending: number, failed: number) =>
      smsText({ present: 1, absent: 1, runAwayed: 0, sms: { successful, pending, failed } });
    assert.deepEqual(s(2, 0, 0), { text: '2 guardians texted', failed: null });
    assert.deepEqual(s(1, 1, 2), {
      text: '1 guardian texted · 1 text on the way',
      failed: '2 texts failed',
    });
    assert.equal(s(0, 0, 0), null);
  });
  it('finds the next school day past holidays and off days', () => {
    const xmas = {
      id: 1,
      title: 'Christmas Day',
      start_date: '2026-12-25',
      end_date: '2026-12-25',
      is_optional: false,
    };
    assert.equal(offToday(T, [5, 6], [xmas]), null);
    assert.equal(
      offToday('2026-12-25', [5, 6], [xmas])?.text,
      'Christmas Day. Classes are back on Sunday.',
    );
    assert.equal(
      offToday('2026-12-26', [5, 6], [])?.text,
      'Saturday is a weekly off day. Classes are back on Sunday.',
    );
    assert.equal(offToday('2026-12-24', [5, 6], [{ ...xmas, is_optional: true }]), null);
  });
});

describe('coming up', () => {
  it('lists holidays, result days and events, soonest first', () => {
    const items = comingUp(
      {
        holidays: [
          {
            id: 1,
            title: 'Christmas Day',
            start_date: '2026-12-25',
            end_date: '2026-12-25',
            is_optional: false,
          },
        ],
        exams: [exam({})],
        events: [
          { id: 1, title: 'Prize giving', date: '2026-12-31', location: 'School hall' },
          { id: 2, title: 'Past', date: '2026-12-01', location: '' },
        ],
      },
      T,
      3,
    );
    assert.deepEqual(
      items.map((i) => [i.title, i.sub, i.chip]),
      [
        ['Christmas Day', 'Holiday · Friday', 'In 3 days'],
        ['Annual Exam results', 'Class Six to Nine', null],
        ['Prize giving', 'Event · School hall', null],
      ],
    );
  });
  it('names the classes of an exam', () => {
    assert.equal(levelsText([9, 6]), 'Class Six, Class Nine');
    assert.equal(levelsText([6, 7, 8]), 'Class Six to Eight');
    assert.equal(levelsText([]), '');
  });
});
