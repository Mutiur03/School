import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slideBox } from './slide-geometry';

test('slideBox adds up the widths before the chosen item', () => {
  const w = { a: 50, b: 80, c: 30 };
  assert.deepEqual(slideBox(w, ['a', 'b', 'c'], 'a', 4, 4), { x: 4, width: 50 });
  assert.deepEqual(slideBox(w, ['a', 'b', 'c'], 'c', 4, 4), { x: 142, width: 30 });
});

test('slideBox waits for the widths it needs, and has no place for an unknown value', () => {
  assert.equal(slideBox({ b: 80 }, ['a', 'b'], 'b', 4), null);
  assert.equal(slideBox({ a: 50 }, ['a'], 'z', 4), null);
});
