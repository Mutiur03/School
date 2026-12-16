import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ClassResultsLine, ClassResultsStudent } from '@/lib/api';
import {
  gradeSpread,
  markCell,
  mostFailed,
  nothingEntered,
  ordinal,
  resultChips,
  resultCounts,
  resultRow,
  rowLine,
  shortColumn,
  shownStudents,
  studentNote,
  subjectHighest,
  subjectLine,
  topStudents,
} from './view';

const line = (
  id: number,
  mark: number | null,
  lg: string | null,
  o: Partial<ClassResultsLine> = {},
): ClassResultsLine => ({
  id,
  name: `S${id}`,
  full: 100,
  continuous: false,
  mark,
  lg,
  gp: null,
  parts: [],
  fourth: false,
  ...o,
});

const stu = (o: Partial<ClassResultsStudent>): ClassResultsStudent => ({
  enrollmentId: 1,
  studentId: 1,
  roll: 1,
  name: 'A',
  section: 'A',
  group: null,
  state: 'passed',
  total: 0,
  full: 200,
  gpa: null,
  grade: null,
  position: null,
  failed: [],
  missing: [],
  subjects: [],
  ...o,
});

const list = [
  stu({
    enrollmentId: 1,
    roll: 1,
    name: 'Rafi',
    state: 'passed',
    gpa: 5,
    grade: 'A+',
    position: 1,
    total: 180,
    subjects: [line(1, 90, 'A+'), line(2, 90, 'A+')],
  }),
  stu({
    enrollmentId: 2,
    roll: 2,
    name: 'Nadia',
    state: 'passed',
    gpa: 4,
    grade: 'A',
    position: 2,
    total: 150,
    subjects: [line(1, 70, 'A'), line(2, 80, 'A+')],
  }),
  stu({
    enrollmentId: 3,
    roll: 3,
    name: 'Tanvir',
    state: 'failed',
    gpa: 0,
    grade: 'F',
    failed: ['S2'],
    total: 100,
    subjects: [line(1, 80, 'A+'), line(2, 20, 'F')],
  }),
  stu({
    enrollmentId: 4,
    roll: 4,
    name: 'Mim',
    state: 'missing',
    missing: ['S2'],
    total: 60,
    subjects: [line(1, 60, 'A-'), line(2, null, null)],
  }),
];

describe('results view', () => {
  it('counts and rates over students with every mark', () => {
    const c = resultCounts(list);
    assert.deepEqual(c, {
      all: 4,
      passed: 2,
      failed: 1,
      missing: 1,
      five: 1,
      rate: '67%',
      avg: '4.50',
    });
    assert.deepEqual(
      resultChips(c).map((x) => x.key),
      ['all', 'passed', 'failed', 'missing'],
    );
    assert.equal(resultCounts([]).rate, '—');
  });

  it('filters, searches and sorts by merit', () => {
    assert.deepEqual(
      shownStudents(list, { filter: 'failed', search: '', sort: 'roll' }).map((s) => s.roll),
      [3],
    );
    assert.deepEqual(
      shownStudents(list, { filter: 'all', search: 'nad', sort: 'roll' }).map((s) => s.roll),
      [2],
    );
    assert.deepEqual(
      shownStudents(list, { filter: 'all', search: '4', sort: 'roll' }).map((s) => s.roll),
      [4],
    );
    assert.deepEqual(
      shownStudents(list, { filter: 'all', search: '', sort: 'merit' }).map((s) => s.roll),
      [1, 2, 3, 4],
    );
  });

  it('builds row lines and the result column', () => {
    assert.equal(rowLine(list[2]!).text, 'Failed in S2');
    assert.equal(rowLine(list[3]!).text, 'Not entered: S2');
    const r = resultRow(list[3]!, 'merit');
    assert.equal(r.badge, '1 missing');
    assert.equal(r.total, '60 so far');
    assert.equal(r.lead, '—');
    assert.equal(resultRow(list[0]!, 'merit').lead, '1st');
    assert.equal(resultRow(list[0]!, 'roll').result, 'Passed');
  });

  it('marks table cells', () => {
    assert.deepEqual(markCell(list[2]!, 2), { text: '20', tone: 'fail' });
    assert.deepEqual(markCell(list[3]!, 2), { text: '—', tone: 'missing' });
    assert.deepEqual(markCell(list[0]!, 9), { text: '·', tone: 'none' });
    const fourth = stu({ subjects: [line(5, 20, 'F', { fourth: true })] });
    assert.equal(markCell(fourth, 5).tone, 'ok');
  });

  it('short column heads', () => {
    assert.equal(shortColumn('Mathematics'), 'Math');
    assert.equal(shortColumn('Higher Mathematics'), 'H.Math');
    assert.equal(shortColumn('Bangla 1st Paper'), 'Ban 1');
    assert.equal(shortColumn('ICT'), 'ICT');
    assert.equal(shortColumn('Religion and Moral Education'), 'Rel');
  });

  it('glance: grades, most F and top three', () => {
    const spread = gradeSpread(list);
    assert.equal(spread.find((g) => g.grade === 'A+')!.count, 1);
    assert.equal(spread.find((g) => g.grade === 'F')!.ratio, 1);
    assert.deepEqual(mostFailed(list), [{ name: 'S2', text: '1 student' }]);
    assert.deepEqual(
      topStudents(list).map((s) => s.roll),
      [1, 2],
    );
    assert.equal(ordinal(11), '11th');
    assert.equal(ordinal(22), '22nd');
  });

  it('student lines and notes', () => {
    const hi = subjectHighest(list);
    assert.equal(hi.get(1), 90);
    const l = subjectLine(list[3]!.subjects[1]!, hi);
    assert.equal(l.badge, 'Not entered');
    assert.equal(l.sub, 'Not entered yet');
    assert.equal(subjectLine(list[1]!.subjects[0]!, hi).sub, 'Highest 90');
    assert.equal(studentNote(list[2]!)!.tone, 'red');
    assert.equal(studentNote(list[3]!)!.tone, 'amber');
    assert.equal(studentNote(list[0]!), null);
  });

  it('knows when nothing is entered', () => {
    assert.equal(nothingEntered(list), false);
    assert.equal(nothingEntered([stu({ subjects: [line(1, null, null)] })]), true);
    assert.equal(nothingEntered([]), false);
  });
});
