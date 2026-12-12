import assert from 'node:assert/strict';
import { test } from 'node:test';
import { userMenuPosition } from './user-menu-position';

const insets = { top: 24, bottom: 34 };

test('sheet is pinned to the bottom edge, full width, above the home indicator', () => {
  assert.deepEqual(userMenuPosition('sheet', insets, 12), {
    left: 0,
    right: 0,
    bottom: 0,
    paddingBottom: 50,
  });
});

test('dropdown sits under the navbar and clear of the status bar', () => {
  assert.deepEqual(userMenuPosition('dropdown', insets, 12), { top: 84, right: 16 });
});

test('dropup sits above the footer at the given left edge', () => {
  assert.deepEqual(userMenuPosition('dropup', insets, 80), { bottom: 106, left: 80 });
});

test('no placement returns undefined keys (they would override className on native)', () => {
  for (const p of ['sheet', 'dropdown', 'dropup'] as const) {
    for (const [k, v] of Object.entries(userMenuPosition(p, insets, 12))) {
      assert.notEqual(v, undefined, `${p}.${k}`);
    }
  }
});
