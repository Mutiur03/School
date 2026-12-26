/**
 * What the marks entry screens show: exam rows, subject progress, list rows and chips, the save
 * bar line, and what happens to the typed marks after a partial save.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ClassMarksRow, Exam, RosterStudent, Subject } from '@/lib/api';
import type { Draft, Saved } from './entry';
import {
  chips,
  entryColumns,
  examRow,
  filterRows,
  keepDraft,
  listCounts,
  markRow,
  overLines,
  publishedNote,
  saveNote,
  saveOutcome,
  savedProgress,
  scopeNote,
  shortClass,
  shortDate,
  studentLines,
  studentMeta,
  subjectMeta,
  yearExams,
} from './view';

const subject = (o: Partial<Subject> = {}): Subject => ({
  id: 11,
  name: 'Bangla 1st Paper',
  class: 9,
  year: 2026,
  full_mark: 100,
  pass_mark: 33,
  cq_mark: 70,
  mcq_mark: 30,
  practical_mark: 0,
  cq_pass_mark: 0,
  mcq_pass_mark: 0,
  practical_pass_mark: 0,
  group: null,
  subject_type: 'single',
  parent_id: null,
  assessment_type: 'exam',
  marking_scheme: 'BREAKDOWN',
  priority: 1,
  ...o,
});
const BANGLA = subject();
const ENGLISH = subject({
  id: 12,
  name: 'English 1st Paper',
  marking_scheme: 'TOTAL',
  cq_mark: 0,
  mcq_mark: 0,
});
const PHYSICS = subject({
  id: 21,
  name: 'Physics',
  group: 'Science',
  cq_mark: 50,
  mcq_mark: 25,
  practical_mark: 25,
});
const NOLIMITS = subject({
  id: 30,
  name: 'Bangla 2nd Paper',
  full_mark: 0,
  cq_mark: 0,
  mcq_mark: 0,
});

const st = (id: number, o: Partial<RosterStudent> = {}): RosterStudent => ({
  student_id: id,
  name: `Student ${id}`,
  roll: id,
  class: 9,
  section: 'A',
  group: 'Science',
  ...o,
});

const exam = (o: Partial<Exam> = {}): Exam => ({
  id: 1,
  exam_name: 'Half Yearly',
  exam_year: 2026,
  levels: [6, 7, 8, 9, 10],
  visible: true,
  start_date: '2026-06-10',
  end_date: '2026-06-24',
  result_date: '2026-07-10',
  return_date: null,
  exam_type_id: 1,
  is_year_end: false,
  routine: null,
  ...o,
});
const label = (c: number) => (c === 10 ? 'Class Ten' : c === 9 ? 'Class Nine' : `Class ${c}`);

describe('dates and names', () => {
  it('formats dates without a time zone', () => {
    assert.equal(shortDate('2026-07-10'), 'Jul 10');
    assert.equal(shortDate('2026-03-02T00:00:00Z'), 'Mar 2');
    assert.equal(shortDate(''), '');
  });
  it('drops "Class" from the picker value', () => {
    assert.equal(shortClass('Class Nine A'), 'Nine A');
    assert.equal(shortClass('KG'), 'KG');
  });
});

describe('exam picker', () => {
  it('lists a year in date order, one per name', () => {
    const list = yearExams(
      [
        exam({ id: 3, exam_name: 'Annual', start_date: '2026-11-20' }),
        exam({ id: 1, exam_name: 'First Term', start_date: '2026-03-02' }),
        exam({ id: 4, exam_name: 'First Term', start_date: '2026-03-02' }),
        exam({ id: 9, exam_year: 2025 }),
      ],
      2026,
    );
    assert.deepEqual(
      list.map((e) => e.id),
      [1, 3],
    );
  });
  it('shows dates, results and the badge', () => {
    const out = examRow(exam(), 9, label);
    assert.equal(out.line, 'Jun 10 to Jun 24 · Results out Jul 10');
    assert.deepEqual(out.badge, { text: 'Results out', tone: 'green' });
    assert.equal(out.off, false);
    const annual = examRow(
      exam({ visible: false, is_year_end: true, result_date: '2026-12-28' }),
      9,
      label,
    );
    assert.equal(annual.line.endsWith('Results on Dec 28'), true);
    assert.deepEqual(annual.badge, { text: 'Year end', tone: 'blue' });
  });
  it('marks an exam the open class does not sit', () => {
    const out = examRow(exam({ exam_name: 'Pre-test', levels: [10] }), 9, label);
    assert.equal(out.off, true);
    assert.equal(out.line.endsWith('Class Ten only'), true);
    assert.deepEqual(out.badge, { text: 'Not for Nine', tone: 'grey' });
    assert.equal(examRow(exam({ levels: [10] }), null, label).off, false);
  });
  it('says when results are already out', () => {
    assert.equal(
      publishedNote(exam()),
      'Half Yearly results came out on Jul 10. Students, parents and the website see any change as soon as you save.',
    );
  });
});

describe('subjects', () => {
  it('shows only parts with a limit', () => {
    assert.deepEqual(
      entryColumns(BANGLA).map((c) => c.label),
      ['CQ', 'MCQ'],
    );
    assert.deepEqual(
      entryColumns(ENGLISH).map((c) => `${c.label}/${c.max}`),
      ['Marks/100'],
    );
  });
  it('describes the limits', () => {
    assert.equal(subjectMeta(BANGLA), 'CQ 70 · MCQ 30');
    assert.equal(subjectMeta(ENGLISH), 'Out of 100');
    assert.equal(subjectMeta(PHYSICS), 'CQ 50 · MCQ 25 · Prac 25 · Science only');
    assert.equal(subjectMeta(NOLIMITS), 'No mark limits yet');
  });
  it('counts saved marks per subject, group subjects for their group only', () => {
    const roster = [st(1), st(2, { group: 'Humanities' }), st(3)];
    const mark = (subject_id: number, o: Partial<ClassMarksRow['marks'][number]> = {}) => ({
      subject_id,
      subject: '',
      priority: 1,
      marking_scheme: 'BREAKDOWN' as const,
      cq_marks: null,
      mcq_marks: null,
      practical_marks: null,
      marks: null,
      ...o,
    });
    const rows: ClassMarksRow[] = [
      {
        ...st(1),
        marks: [mark(11, { cq_marks: 40, marks: 40 }), mark(21, { mcq_marks: 0, marks: 0 })],
      },
      { ...st(2, { group: 'Humanities' }), marks: [mark(11), mark(21, { cq_marks: 30 })] },
      { ...st(3), marks: [mark(12, { marks: 70, marking_scheme: 'TOTAL' })] },
    ];
    const p = savedProgress([BANGLA, ENGLISH, PHYSICS, NOLIMITS], roster, rows);
    assert.equal(p.get(11)!.text, '1 of 3');
    assert.equal(p.get(12)!.text, '1 of 3');
    // Physics: only the two Science students; a 0 counts as entered.
    assert.equal(p.get(21)!.text, '1 of 2');
    assert.equal(p.get(30)!.text, 'Set limits');
    assert.equal(p.get(30)!.tone, 'limits');
  });
  it('explains who takes a group subject', () => {
    assert.equal(scopeNote(BANGLA, 40, 0), null);
    assert.equal(
      scopeNote(PHYSICS, 28, 3),
      '28 Science students take Physics. Some take it as their 4th subject.',
    );
  });
});

describe('list rows', () => {
  const saved: Saved = { 1: { cq_marks: 50, mcq_marks: 20, practical_marks: null, marks: 70 } };
  const rowOf = (draft: Draft, student = st(1)) =>
    markRow({
      subject: BANGLA,
      student,
      draft,
      saved,
      changed: new Set(Object.keys(draft).map(Number)),
    });

  it('shows saved, changed, over and empty rows', () => {
    const ok = rowOf({});
    assert.equal(ok.tone, 'saved');
    assert.equal(ok.total, '70');
    assert.deepEqual(ok.texts, ['50', '20']);
    assert.equal(rowOf({ 1: { cq_marks: '55' } }).line, 'Changed, not saved');
    const over = rowOf({ 1: { cq_marks: '78' } });
    assert.equal(over.tone, 'over');
    assert.equal(over.line, 'CQ 78 is over 70');
    assert.equal(over.total, '98');
    const empty = rowOf({}, st(2));
    assert.equal(empty.tone, 'empty');
    assert.equal(empty.total, '—');
    assert.equal(empty.line, 'Not entered');
  });
  it('tags the group and the 4th subject', () => {
    const r = markRow({
      subject: PHYSICS,
      student: { ...st(4), fourth_subject_id: 21 },
      draft: {},
      saved: { 4: { cq_marks: 40, mcq_marks: 20, practical_marks: 20, marks: 80 } },
      changed: new Set(),
    });
    assert.equal(r.tags, 'Science · 4th subject');
    assert.equal(r.line, 'Science · 4th subject');
    assert.equal(r.status, 'Saved');
  });
  it('counts, filters and offers chips', () => {
    const rows = [rowOf({}), rowOf({ 2: { cq_marks: '78' } }, st(2)), rowOf({}, st(3))];
    const c = listCounts(rows);
    assert.deepEqual(c, { all: 3, todo: 1, changed: 1, over: 1, entered: 2 });
    assert.deepEqual(
      chips(c, 'all').map((x) => x.label),
      ['All', 'Not entered', 'Changed', 'Over the limit'],
    );
    assert.deepEqual(
      chips(listCounts([rows[0]!]), 'all').map((x) => x.label),
      ['All', 'Not entered'],
    );
    assert.deepEqual(
      filterRows(rows, 'over', '').map((r) => r.roll),
      [2],
    );
    assert.deepEqual(
      filterRows(rows, 'all', '3').map((r) => r.roll),
      [3],
    );
    assert.deepEqual(
      filterRows(rows, 'all', 'student 1').map((r) => r.roll),
      [1],
    );
    assert.deepEqual(overLines(rows), [{ roll: 2, name: 'Student 2', text: 'CQ 78 is over 70' }]);
  });
  it('words the save bar', () => {
    assert.deepEqual(saveNote({ all: 9, todo: 0, changed: 4, over: 0, entered: 9 }, false), {
      text: '4 students changed, not saved yet',
      danger: false,
    });
    assert.deepEqual(saveNote({ all: 9, todo: 0, changed: 4, over: 2, entered: 9 }, false), {
      text: '2 marks are over the limit. Fix before saving.',
      danger: true,
    });
    assert.equal(
      saveNote({ all: 9, todo: 0, changed: 1, over: 0, entered: 9 }, true).text,
      'Saving marks for 1 student…',
    );
  });
});

describe('after saving', () => {
  const roster = [st(14, { name: 'Mahfuz Rahman' }), st(15)];
  it('says how many were saved', () => {
    assert.deepEqual(saveOutcome({ count: 4, errors: [], conflicts: [] }, BANGLA, 4, roster), {
      kind: 'saved',
      toast: 'Saved Bangla 1st Paper marks for 4 students.',
    });
  });
  it('keeps the marks someone else changed, for the user to settle', () => {
    assert.deepEqual(saveOutcome({ count: 3, errors: [], conflicts: [4] }, BANGLA, 4, roster), {
      kind: 'conflict',
      keep: [4],
    });
  });
  it('lists the skipped students and keeps their marks', () => {
    const out = saveOutcome(
      { count: 3, errors: ['Student 14 not enrolled in 2026'], conflicts: [] },
      BANGLA,
      4,
      roster,
    );
    assert.equal(out.kind, 'partial');
    if (out.kind !== 'partial') return;
    assert.equal(out.title, 'Saved 3 students, 1 skipped');
    assert.deepEqual(out.lines, [
      { roll: 14, name: 'Mahfuz Rahman', text: 'Not enrolled for 2026' },
    ]);
    assert.deepEqual(out.keep, [14]);
    assert.deepEqual(keepDraft({ 14: { cq_marks: '5' }, 15: { cq_marks: '6' } }, out.keep), {
      14: { cq_marks: '5' },
    });
  });
});

describe('student sheet', () => {
  const row = (marks: ClassMarksRow['marks']): ClassMarksRow => ({ ...st(1), marks });
  const mark = (subject_id: number, o: Partial<ClassMarksRow['marks'][number]> = {}) => ({
    subject_id,
    subject: '',
    priority: 1,
    marking_scheme: 'BREAKDOWN' as const,
    cq_marks: null,
    mcq_marks: null,
    practical_marks: null,
    marks: null,
    ...o,
  });

  it('lists the subjects the student takes with saved or typed marks', () => {
    const student = st(1, { fourth_subject_id: 21 });
    const { lines, entered } = studentLines({
      student,
      subjects: [BANGLA, ENGLISH, PHYSICS, NOLIMITS],
      saved: row([mark(12, { marking_scheme: 'TOTAL', marks: 80 }), mark(21, { cq_marks: 40 })]),
      currentId: 11,
      currentTexts: ['50', '20'],
    });
    assert.deepEqual(
      lines.map((l) => [l.name, l.note, l.total, l.current]),
      [
        ['Bangla 1st Paper', 'CQ 50 + MCQ 20', '70/100', true],
        ['English 1st Paper', 'Out of 100', '80/100', false],
        ['Physics', 'CQ 40 · 4th subject', '40/100', false],
        ['Bangla 2nd Paper', 'No mark limits yet', '—', false],
      ],
    );
    assert.equal(entered, 3);
  });

  it("leaves out another group's subjects", () => {
    const { lines } = studentLines({
      student: st(1, { group: 'Arts' }),
      subjects: [BANGLA, PHYSICS],
      saved: undefined,
      currentId: null,
      currentTexts: null,
    });
    assert.deepEqual(
      lines.map((l) => [l.name, l.note]),
      [['Bangla 1st Paper', 'Not entered']],
    );
  });

  it('says roll, class, group and 4th subject', () => {
    assert.equal(
      studentMeta(st(4, { fourth_subject_id: 21 }), 'Nine A', [BANGLA, PHYSICS]),
      'Roll 4 · Nine A · Science · 4th subject Physics',
    );
    assert.equal(studentMeta(st(4, { group: null }), 'Six', []), 'Roll 4 · Six');
  });
});
