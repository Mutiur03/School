import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { withheldCell } from '@school/shared-schemas';
import {
  columnRows,
  DEFAULT_SETUP,
  isDefaultSetup,
  moveColumn,
  pageColumns,
  parseSetup,
  previewWidths,
  setupChoices,
  toggleColumn,
  withColumns,
  type ColumnSetup,
} from './final-columns';

const ALL = { mid: true, last: true };
const LAST = { mid: false, last: true };
const only = (...shown: string[]): ColumnSetup => ({
  ...DEFAULT_SETUP,
  hidden: DEFAULT_SETUP.order.filter((k) => !shown.includes(k)),
});
const row = (s: ColumnSetup, key: string, kinds = ALL) =>
  columnRows(s, kinds, 'Class Ten').find((r) => r.key === key);

describe('final result PDF columns', () => {
  it('lists the columns of the classes in the PDF', () => {
    assert.equal(columnRows(DEFAULT_SETUP, ALL, 'Class Ten').length, 9);
    assert.equal(row(DEFAULT_SETUP, 'new_roll')?.note, 'Not in Class Ten');
    assert.equal(row(DEFAULT_SETUP, 'result')?.note, 'Class Ten only');
    assert.equal(row(DEFAULT_SETUP, 'result', { mid: true, last: false }), undefined);
    assert.equal(row(DEFAULT_SETUP, 'result', LAST)?.note, '');
    assert.equal(row(DEFAULT_SETUP, 'next_class', LAST), undefined);
  });

  it('moves a column, also past ones that are not listed', () => {
    const listed = columnRows(DEFAULT_SETUP, LAST, '').map((r) => r.key);
    const s = moveColumn(DEFAULT_SETUP, listed, 0, listed.length - 1);
    assert.deepEqual(s.order.slice(-2), ['result', 'rank']);
    assert.equal(moveColumn(s, s.order, 8, 0).order[0], 'rank');
    assert.equal(moveColumn(s, s.order, 0, -1), s);
  });

  it('blank and repeated titles warn; hidden columns do not count', () => {
    const s = { ...DEFAULT_SETUP, titles: { gpa: ' ', roll: 'Roll', new_roll: 'roll' } };
    assert.equal(row(s, 'gpa')?.note, 'Blank prints “GPA”');
    assert.equal(row(s, 'roll')?.note, 'Same title twice');
    const h = toggleColumn(s, 'new_roll');
    assert.equal(row(h, 'roll')?.warn, false);
    assert.equal(row(h, 'new_roll')?.note, 'Not in the PDF');
    assert.deepEqual(toggleColumn(h, 'new_roll').hidden, []);
  });

  it('keeps one column on every page', () => {
    assert.equal(row(only('name'), 'name')?.locked, true);
    // Rank is the only column left for the last class, though Class Six also has Next Class.
    assert.equal(row(only('rank', 'next_class'), 'rank')?.locked, true);
    assert.equal(row(only('rank', 'next_class'), 'next_class')?.locked, false);
    // Saved for the last class, opened for the others: the name comes back.
    const s = withColumns(only('result'), { mid: true, last: false });
    assert.deepEqual(pageColumns(s, false), ['name']);
    assert.equal(withColumns(only('result'), LAST).hidden.length, 8);
  });

  it('sends nothing for the default setup, else the shown columns with their titles', () => {
    assert.equal(setupChoices(DEFAULT_SETUP), undefined);
    assert.deepEqual(
      setupChoices({ ...only('name', 'gpa'), titles: { name: ' Pupil ', gpa: '' } }),
      [
        { key: 'name', title: 'Pupil' },
        { key: 'gpa', title: 'GPA' },
      ],
    );
  });

  it('reads what was saved and repairs the rest', () => {
    assert.deepEqual(parseSetup(null), DEFAULT_SETUP);
    assert.deepEqual(parseSetup('{'), DEFAULT_SETUP);
    const s = parseSetup(
      '{"order":["name","old","name"],"titles":{"name":"Pupil","x":1},"hidden":["gpa",3]}',
    );
    assert.equal(s.order.length, 9);
    assert.equal(s.order[0], 'name');
    assert.deepEqual(s.titles, { name: 'Pupil' });
    assert.deepEqual(s.hidden, ['gpa']);
    // Saved before sorting existed, or with an unknown one: by rank.
    assert.equal(s.sort, 'rank');
    assert.equal(parseSetup('{"sort":"name"}').sort, 'rank');
    const roll = parseSetup('{"sort":"roll"}');
    assert.equal(roll.sort, 'roll');
    assert.equal(isDefaultSetup(roll), false);
  });

  it('a withheld student is always marked, and shows no marks', () => {
    const cells = (keys: Parameters<typeof withheldCell>[2]) =>
      keys.map((k) => withheldCell(k, `${k} value`, keys));
    assert.deepEqual(cells(['rank', 'name', 'roll', 'total', 'result']), [
      'Withheld',
      'name value',
      'roll value',
      '-',
      'Withheld',
    ]);
    assert.deepEqual(cells(['name', 'gpa']), ['name value (Withheld)', '-']);
    assert.deepEqual(cells(['roll', 'gpa', 'fails']), ['roll value', 'Withheld', '-']);
    assert.deepEqual(cells(['roll']), ['roll value (Withheld)']);
  });

  it('preview widths fill the table', () => {
    for (const s of [DEFAULT_SETUP, only('rank'), only('gpa', 'total')]) {
      const w = previewWidths(s, pageColumns(s, false));
      assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    }
  });
});
