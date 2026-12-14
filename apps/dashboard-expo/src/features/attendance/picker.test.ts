import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  doneSummary,
  matchesClass,
  openingClass,
  parseRecent,
  pickerItems,
  pushRecent,
  serializeRecent,
} from './picker';

// The mockup's school: Play without sections, named and letter sections, 18 class-sections.
const SCHOOL: Record<number, string[]> = {
  [-2]: [''],
  0: ['A', 'B'],
  1: ['A', 'B'],
  5: ['Rose', 'Lily', 'Tulip'],
  6: ['A', 'B', 'C'],
  8: ['A', 'B', 'C', 'D'],
  9: ['Science', 'Business Studies', 'Humanities'],
};
const classes = Object.keys(SCHOOL)
  .map(Number)
  .sort((a, b) => a - b);
const sectionsOf = (c: number) => SCHOOL[c] ?? [''];
const DONE = new Set(['-2|', '0|A', '0|B', '6|A', '6|B', '9|Science']);
const isDone = (l: number, s: string) => DONE.has(`${l}|${s}`);

describe('recent classes', () => {
  it('reads the stored list, newest first, dropping unknown classes, sections and repeats', () => {
    const raw = JSON.stringify(['8|A', '6|B', '8|A', '7|A', '6|Z', '9|Science', '1|A']);
    assert.deepEqual(parseRecent(raw, classes, sectionsOf), [
      { level: 8, section: 'A' },
      { level: 6, section: 'B' },
      { level: 9, section: 'Science' },
    ]);
  });
  it('reads the older single class number as its first section', () => {
    assert.deepEqual(parseRecent('8', classes, sectionsOf), [{ level: 8, section: 'A' }]);
    assert.deepEqual(parseRecent('-2', classes, sectionsOf), [{ level: -2, section: '' }]);
    assert.deepEqual(parseRecent('7', classes, sectionsOf), []);
  });
  it('ignores empty or broken values', () => {
    for (const raw of [null, undefined, '', '  ', '{', '{"a":1}', '["x"]'])
      assert.deepEqual(parseRecent(raw, classes, sectionsOf), []);
  });
  it('moves a pick to the front and keeps three', () => {
    const list = [
      { level: 8, section: 'A' },
      { level: 6, section: 'B' },
      { level: 9, section: 'Science' },
    ];
    const next = pushRecent(list, { level: 6, section: 'B' });
    assert.deepEqual(
      next.map((p) => `${p.level}${p.section}`),
      ['6B', '8A', '9Science'],
    );
    const fresh = pushRecent(list, { level: -2, section: '' });
    assert.equal(fresh.length, 3);
    assert.equal(serializeRecent(fresh), '["-2|","8|A","6|B"]');
    assert.deepEqual(parseRecent(serializeRecent(fresh), classes, sectionsOf), fresh);
  });
});

describe('opening class', () => {
  const recent = [
    { level: 8, section: 'B' },
    { level: 6, section: 'C' },
  ];
  it('opens the last class in its most recent section here', () => {
    assert.deepEqual(openingClass(recent, 6, sectionsOf), { level: 6, section: 'C' });
  });
  it('opens a class picked elsewhere (marks, running away) in its first section', () => {
    assert.deepEqual(openingClass(recent, 9, sectionsOf), { level: 9, section: 'Science' });
  });
  it('falls back to the newest recent class, or nothing', () => {
    assert.deepEqual(openingClass(recent, null, sectionsOf), { level: 8, section: 'B' });
    assert.equal(openingClass([], null, sectionsOf), null);
  });
});

describe('class picker items', () => {
  it('groups classes by band with progress and section chips', () => {
    const items = pickerItems({
      classes,
      sectionsOf,
      isDone,
      current: { level: 8, section: 'A' },
    });
    assert.deepEqual(
      items.map((i) => (i.kind === 'band' ? `# ${i.label}` : `${i.name}: ${i.progress}`)),
      [
        '# Pre-primary',
        'Play: Done',
        'KG: All done',
        '# Primary',
        'Class One: 0 of 2 done',
        'Class Five: 0 of 3 done',
        '# Secondary',
        'Class Six: 2 of 3 done',
        'Class Eight: 0 of 4 done',
        'Class Nine: 1 of 3 done',
      ],
    );
    const play = items[1]!;
    assert.ok(play.kind === 'class');
    assert.deepEqual(play.sections, [
      { section: '', label: 'Whole class', a11y: 'Play, done today', done: true, on: false },
    ]);
    const eight = items.find((i) => i.kind === 'class' && i.level === 8);
    assert.ok(eight?.kind === 'class');
    assert.deepEqual(
      eight.sections.map((s) => [s.label, s.on, s.a11y]),
      [
        ['A', true, 'Class Eight A, not yet'],
        ['B', false, 'Class Eight B, not yet'],
        ['C', false, 'Class Eight C, not yet'],
        ['D', false, 'Class Eight D, not yet'],
      ],
    );
  });
  it('search keeps only matching sections and drops empty bands', () => {
    const find = (query: string) =>
      pickerItems({ classes, sectionsOf, isDone, current: null, query }).flatMap((i) =>
        i.kind === 'class' ? i.sections.map((s) => `${i.level}${s.section}`) : [`#${i.label}`],
      );
    assert.deepEqual(find('9 sci'), ['#Secondary', '9Science']);
    assert.deepEqual(find('rose'), ['#Primary', '5Rose']);
    assert.deepEqual(find('6b'), ['#Secondary', '6B']);
    assert.deepEqual(find('play'), ['#Pre-primary', '-2']);
    assert.deepEqual(find('nothing like it'), []);
  });
  it('matches full names and short labels', () => {
    assert.ok(matchesClass('class nine bus', 9, 'Business Studies'));
    assert.ok(matchesClass('KG A', 0, 'A'));
    assert.ok(!matchesClass('7', 6, 'A'));
  });
  it('counts every class-section for the done summary', () => {
    assert.equal(doneSummary(classes, sectionsOf, isDone), '6 of 18 done today');
  });
});
