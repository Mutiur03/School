import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Subject } from '@/lib/api';
import {
  classCounts,
  classSummary,
  classTree,
  filterSubjects,
  markParts,
  nextPriority,
  paperName,
  partsText,
  searchTree,
  subjectsFiltered,
  treeForGroup,
  yearSubtitle,
} from './model';

const sub = (o: Partial<Subject>) =>
  ({
    id: 1,
    name: 'Bangla',
    group: null,
    subject_type: 'main',
    cq_mark: 70,
    mcq_mark: 30,
    practical_mark: 0,
    cq_pass_mark: 23,
    mcq_pass_mark: 10,
    practical_pass_mark: 0,
    ...o,
  }) as Subject;

describe('subject filters', () => {
  const list = [
    sub({ id: 1, name: 'Bangla' }),
    sub({ id: 2, name: 'Physics', group: 'Science', subject_type: 'single' }),
    sub({ id: 3, name: 'Bangla 1st', subject_type: 'paper' }),
  ];
  it('filters by name, group (General = none) and type', () => {
    const none = { q: '', groups: [], types: [] } as const;
    assert.equal(filterSubjects(list, none).length, 3);
    assert.deepEqual(
      filterSubjects(list, { ...none, q: 'bangla' }).map((s) => s.id),
      [1, 3],
    );
    assert.deepEqual(
      filterSubjects(list, { ...none, groups: ['Science'] }).map((s) => s.id),
      [2],
    );
    assert.deepEqual(
      filterSubjects(list, { ...none, groups: ['General'] }).map((s) => s.id),
      [1, 3],
    );
    assert.deepEqual(
      filterSubjects(list, { ...none, types: ['paper'] }).map((s) => s.id),
      [3],
    );
    assert.equal(subjectsFiltered(none), false);
    assert.equal(subjectsFiltered({ ...none, q: 'x' }), true);
  });
  it('lists CQ, MCQ and Practical parts', () => {
    assert.deepEqual(
      markParts(sub({})).map((p) => [p.label, p.mark, p.pass]),
      [
        ['CQ', 70, 23],
        ['MCQ', 30, 10],
        ['Practical', 0, 0],
      ],
    );
  });
});

describe('subjects page model', () => {
  const list = [
    sub({ id: 1, name: 'Bangla', class: 9, subject_type: 'main', full_mark: 200, priority: 1 }),
    sub({
      id: 2,
      name: 'Bangla 1st paper',
      class: 9,
      subject_type: 'paper',
      parent_id: 1,
      full_mark: 100,
      priority: 1,
    }),
    sub({
      id: 3,
      name: 'Bangla 2nd paper',
      class: 9,
      subject_type: 'paper',
      parent_id: 1,
      full_mark: 100,
      priority: 2,
    }),
    sub({
      id: 4,
      name: 'Physics',
      class: 9,
      subject_type: 'single',
      group: 'Science',
      full_mark: 100,
      priority: 3,
      marking_scheme: 'BREAKDOWN',
      cq_mark: 50,
      mcq_mark: 25,
      practical_mark: 25,
    }),
    sub({
      id: 5,
      name: 'History',
      class: 9,
      subject_type: 'single',
      group: 'Humanities',
      full_mark: 100,
      priority: 4,
      marking_scheme: 'TOTAL',
    }),
    sub({
      id: 6,
      name: 'Maths',
      class: 6,
      subject_type: 'single',
      full_mark: 100,
      priority: 1,
      marking_scheme: 'TOTAL',
    }),
  ];

  it('nests papers under their main subject', () => {
    const tree = classTree(list, 9);
    assert.deepEqual(
      tree.map((n) => n.s.id),
      [1, 4, 5],
    );
    assert.deepEqual(
      tree[0]?.papers.map((p) => p.id),
      [2, 3],
    );
  });

  it('keeps shared subjects plus the picked group', () => {
    const tree = classTree(list, 9);
    assert.deepEqual(
      treeForGroup(tree, 'Science').map((n) => n.s.id),
      [1, 4],
    );
    assert.equal(treeForGroup(tree, null).length, 3);
  });

  it('finds a main subject by its paper', () => {
    assert.deepEqual(
      searchTree(classTree(list, 9), '2nd').map((n) => n.s.id),
      [1],
    );
  });

  it('counts subjects, not papers, per class', () => {
    const c = classCounts(list);
    assert.equal(c.get(9), 3);
    assert.equal(c.get(6), 1);
  });

  it('describes the parts', () => {
    assert.equal(partsText(list[0]!, 2), '2 papers, marks add up');
    assert.equal(partsText(list[3]!), 'CQ 50 · MCQ 25 · Practical 25');
    assert.equal(partsText(list[4]!), 'Total marks only');
  });

  it('sums up a class', () => {
    const tree = classTree(list, 9);
    assert.equal(
      classSummary(tree, true, null),
      '1 for everyone, 2 by group · pick a group to see what one student sits',
    );
    assert.equal(
      classSummary(tree, true, 'Science'),
      'A Science student sits 2 subjects for 300 marks',
    );
    assert.equal(
      classSummary(classTree(list, 6), false, null),
      'Every student sits 1 subject for 100 marks',
    );
    assert.equal(classSummary([], false, null), 'No subjects yet');
  });

  it('picks the next free place and the paper name', () => {
    assert.equal(nextPriority(list, 9), 5);
    assert.equal(nextPriority(list, 9, 1), 3);
    assert.equal(nextPriority(list, 7), 1);
    assert.equal(paperName(list[0]!, 2), 'Bangla 3rd paper');
  });

  it('writes the year line', () => {
    assert.equal(yearSubtitle(2026, list, false), '2026 · 4 subjects in 2 classes');
    assert.equal(yearSubtitle(2027, [], false), '2027 · no subjects yet');
    assert.equal(yearSubtitle(2026, [], false, true), '2026');
  });
});
