import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ClassResultsLine, ClassResultsStudent } from '@/lib/api';
import {
  gradeSpread,
  mostFailed,
  nothingEntered,
  ordinal,
  resultChips,
  resultCounts,
  resultRow,
  rowLine,
  notTakingNote,
  shortColumn,
  subjectCell,
  subjectMarkRows,
  subjectRanks,
  subjectRowEnd,
  subjectStats,
  takenSubjects,
  bySubject,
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
    const fail = subjectCell(list[2]!, 2);
    assert.equal(fail.mark, '20');
    assert.equal(fail.grade, 'F');
    assert.equal(fail.bg, '#fef2f2');
    assert.equal(fail.bold, true);
    assert.equal(subjectCell(list[3]!, 2).mark, '—');
    assert.equal(subjectCell(list[3]!, 2).grade, 'Not in');
    assert.equal(subjectCell(list[0]!, 9).mark, '·');
    assert.equal(subjectCell(list[0]!, 9, true).bg, '#eff6ff');
    assert.equal(subjectCell(list[0]!, 1).bg, null);
    assert.equal(subjectCell(list[0]!, 1, true).bold, true);
    const fourth = stu({ subjects: [line(5, 20, 'F', { fourth: true })] });
    assert.equal(subjectCell(fourth, 5).grade, 'F · 4th');
    assert.equal(subjectCell(fourth, 5).bg, null);
    assert.deepEqual([subjectRowEnd(list[0]!).total, subjectRowEnd(list[0]!).grade], ['180', 'A+']);
    assert.deepEqual(
      [subjectRowEnd(list[3]!).total, subjectRowEnd(list[3]!).grade, subjectRowEnd(list[3]!).gpa],
      ['60 so far', '1 missing', '—'],
    );
  });

  it('marks by subject: taken subjects, stats and ranks', () => {
    const subjects = [
      { id: 1, name: 'S1', full: 100, continuous: false },
      { id: 2, name: 'S2', full: 100, continuous: false },
      { id: 9, name: 'S9', full: 100, continuous: false },
    ];
    assert.deepEqual(
      takenSubjects(subjects, list).map((x) => x.id),
      [1, 2],
    );
    const withFourth = [
      ...list,
      stu({ enrollmentId: 5, roll: 5, subjects: [line(1, 30, 'F', { fourth: true })] }),
    ];
    assert.deepEqual(subjectStats(withFourth, 2), {
      avg: 63,
      highest: 90,
      fails: 1,
      missing: 1,
      notTaking: 1,
    });
    assert.equal(subjectStats(withFourth, 1).fails, 0);
    assert.equal(subjectStats([], 1).avg, null);
    assert.deepEqual(
      bySubject(list, 2).map((s) => s.roll),
      [1, 2, 3, 4],
    );
    assert.deepEqual(
      bySubject(list, 1).map((s) => s.roll),
      [1, 3, 2, 4],
    );
    const tie = [...list, stu({ enrollmentId: 6, roll: 6, subjects: [line(1, 90, 'A+')] })];
    const r = subjectRanks(tie, 1);
    assert.equal(r.get(1), 1);
    assert.equal(r.get(6), 1);
    assert.equal(r.get(3), 3);
    assert.equal(subjectRanks(list, 2).has(4), false);
  });

  it('phone by-subject rows', () => {
    const sub = { id: 2, name: 'S2', full: 100, continuous: false };
    const notTaker = stu({ enrollmentId: 7, roll: 7, subjects: [line(1, 50, 'B')] });
    const byRoll = subjectMarkRows([...list, notTaker], list, sub, 'roll');
    assert.deepEqual(
      byRoll.map((x) => x.lead),
      ['1', '2', '3', '4'],
    );
    assert.equal(byRoll[2]!.bar, '#fb2c36');
    assert.equal(byRoll[3]!.badge, 'Not entered');
    assert.equal(byRoll[3]!.ratio, 0);
    assert.equal(byRoll[0]!.ratio, 0.9);
    // A search leaves Tanvir alone; his rank still counts the class.
    const merit = subjectMarkRows([list[2]!], list, sub, 'merit');
    assert.equal(merit[0]!.lead, '3rd');
    assert.deepEqual(
      subjectMarkRows(list, list, sub, 'merit').map((x) => x.lead),
      ['1st', '2nd', '3rd', '—'],
    );
    assert.equal(notTakingNote(0, 'S2'), '');
    assert.equal(notTakingNote(1, 'ICT'), '1 student doesn’t take ICT, so they aren’t listed.');
    assert.equal(notTakingNote(3, 'ICT'), '3 students don’t take ICT, so they aren’t listed.');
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
