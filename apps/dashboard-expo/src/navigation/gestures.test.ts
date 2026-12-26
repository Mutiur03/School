import assert from 'node:assert/strict';
import { it } from 'node:test';
import { hasStepBack, pushStepBack, runStepBack } from './step-back';
import { edgeSwipe, isSwipe, swipeDone } from './swipe-model';

it('back runs the newest open step, then the one under it, then leaves the page', () => {
  const ran: string[] = [];
  const offPage = pushStepBack(() => ran.push('page'));
  const offSheet = pushStepBack(() => ran.push('sheet'));
  assert.equal(runStepBack(), true);
  offSheet();
  assert.equal(runStepBack(), true);
  offPage();
  assert.equal(hasStepBack(), false);
  assert.equal(runStepBack(), false);
  assert.deepEqual(ran, ['sheet', 'page']);
});

it('edge swipe: iOS goes back at the edge, otherwise the menu opens', () => {
  const at = { x: 10, canGoBack: true, inStep: false, hasMenu: true };
  assert.equal(edgeSwipe({ ...at, os: 'ios' }), 'back');
  assert.equal(edgeSwipe({ ...at, os: 'ios', canGoBack: false }), 'menu');
  assert.equal(edgeSwipe({ ...at, os: 'ios', x: 60 }), 'menu');
  assert.equal(edgeSwipe({ ...at, os: 'android' }), 'menu');
  assert.equal(edgeSwipe({ ...at, os: 'android', x: 200 }), null);
  // One step in: the bar shows a back arrow, not the menu button.
  assert.equal(edgeSwipe({ ...at, os: 'android', inStep: true }), null);
  assert.equal(edgeSwipe({ ...at, os: 'ios', canGoBack: false, inStep: true }), 'back');
  assert.equal(edgeSwipe({ ...at, os: 'android', hasMenu: false }), null);
});

it('a scroll or a small move is not a swipe', () => {
  assert.equal(isSwipe(30, 5), true);
  assert.equal(isSwipe(30, 40), false);
  assert.equal(isSwipe(-30, 0), false);
  assert.equal(isSwipe(10, 0), false);
  assert.equal(swipeDone(100, 0), true);
  assert.equal(swipeDone(30, 0.9), true);
  assert.equal(swipeDone(40, 0.1), false);
});
