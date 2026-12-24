import assert from 'node:assert/strict';
import { it } from 'node:test';
import { opensAbove } from './popover-side';

it('opens a menu on a side where it fits', () => {
  assert.equal(opensAbove(300, 500, 400), false); // fits below
  assert.equal(opensAbove(300, 500, 80), true); // last row of the table: flips up
  assert.equal(opensAbove(300, 500, 400, true), true); // prefers above
  assert.equal(opensAbove(300, 80, 400, true), false); // prefers above, no room there
  assert.equal(opensAbove(300, 250, 200), true); // fits nowhere: roomier side
  assert.equal(opensAbove(300, 200, 250), false);
});
