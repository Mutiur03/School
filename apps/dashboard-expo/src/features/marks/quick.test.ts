/** One by one entry: where Next goes, the empty-part warning, the limit check and the number pad. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MarkColumn } from './entry';
import {
  back,
  goNext,
  nextLabel,
  pressKey,
  quickNote,
  quickStart,
  skip,
  type QuickContext,
} from './quick';

const CQ_MCQ: MarkColumn[] = [
  { field: 'cq_marks', label: 'CQ', max: 70 },
  { field: 'mcq_marks', label: 'MCQ', max: 30 },
];
const ONE: MarkColumn[] = [{ field: 'marks', label: 'Marks', max: 100 }];
const ctx = (texts: string[], cols = CQ_MCQ, count = 3): QuickContext => ({ cols, count, texts });
const roll = (i: number) => i + 28;

describe('student by student', () => {
  it('goes CQ, then MCQ, then the next roll', () => {
    let s = quickStart();
    assert.equal(nextLabel(s, ctx(['50', '']), roll), 'Next: MCQ');
    s = goNext(s, ctx(['50', '']));
    assert.equal(s.field, 1);
    assert.equal(nextLabel(s, ctx(['50', '20']), roll), 'Next student, roll 29');
    s = goNext(s, ctx(['50', '20']));
    assert.deepEqual([s.index, s.field], [1, 0]);
  });
  it('warns once about an empty part, then goes on', () => {
    let s = { ...quickStart(), field: 1 };
    s = goNext(s, ctx(['50', '']));
    assert.equal(s.warned, true);
    assert.equal(s.field, 1);
    assert.equal(nextLabel(s, ctx(['50', '']), roll), 'Go on, leave MCQ empty');
    assert.equal(
      quickNote(s, ctx(['50', '']), { roll: 28, first: 1, last: 42 }).text,
      'MCQ is empty. Type 0 if roll 28 got zero, or go on and leave it empty for now.',
    );
    s = goNext(s, ctx(['50', '']));
    assert.deepEqual([s.index, s.field, s.warned], [1, 0, false]);
  });
  it('does not warn when nothing was typed', () => {
    const s = goNext({ ...quickStart(), field: 1 }, ctx(['', '']));
    assert.equal(s.index, 1);
  });
  it('blocks moving on while a box is over its limit', () => {
    const s = quickStart();
    const c = ctx(['78', '']);
    assert.equal(goNext(s, c), s);
    assert.equal(skip(s, c), s);
    assert.equal(
      quickNote(s, c, { roll: 28, first: 1, last: 42 }).text,
      'CQ is out of 70, so 78 is too high. Fix it to move on or save.',
    );
  });
  it('ends after the last roll', () => {
    const s = goNext({ ...quickStart(2), field: 1 }, ctx(['50', '20']));
    assert.equal(s.done, true);
    assert.equal(nextLabel({ ...quickStart(2), field: 1 }, ctx(['50', '20']), roll), 'Finish');
  });
  it('skips and goes back to the first box', () => {
    const s = skip({ ...quickStart(), field: 1 }, ctx(['', '']));
    assert.deepEqual([s.index, s.field], [1, 0]);
    assert.deepEqual([back(s, ctx(['', ''])).index, back(s, ctx(['', ''])).field], [0, 0]);
  });
});

describe('one type at a time', () => {
  it('goes down the rolls, then starts again with the next part', () => {
    let s = quickStart(0, 'type');
    assert.equal(nextLabel(s, ctx(['50', '']), roll), 'Next: roll 29 CQ');
    s = goNext(s, ctx(['50', '']));
    assert.deepEqual([s.index, s.field, s.warned], [1, 0, false]);
    s = goNext({ ...s, index: 2 }, ctx(['50', '']));
    assert.deepEqual([s.index, s.field], [0, 1]);
    assert.equal(
      quickNote(quickStart(0, 'type'), ctx(['', '']), { roll: 28, first: 1, last: 42 }).text,
      'CQ for every roll first. After roll 42 it starts again from roll 1 with MCQ.',
    );
  });
  it('is the same as student order for a single mark', () => {
    const s = goNext(quickStart(0, 'type'), ctx([''], ONE));
    assert.deepEqual([s.index, s.field], [1, 0]);
    assert.equal(
      quickNote(quickStart(), ctx([''], ONE), { roll: 28, first: 1, last: 42 }).text,
      'One mark out of 100 per student. Next goes to the next roll.',
    );
  });
});

describe('number pad', () => {
  it('types up to three digits, clears and deletes', () => {
    assert.equal(pressKey('', '5'), '5');
    assert.equal(pressKey('5', '8'), '58');
    assert.equal(pressKey('100', '1'), '100');
    assert.equal(pressKey('0', '7'), '7');
    assert.equal(pressKey('58', '⌫'), '5');
    assert.equal(pressKey('58', 'Clear'), '');
  });
});
