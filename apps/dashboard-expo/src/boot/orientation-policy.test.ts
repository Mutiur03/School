import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPhoneScreen } from './orientation-policy';

test('phones are portrait-locked, in either orientation', () => {
  assert.equal(isPhoneScreen(390, 844), true);
  assert.equal(isPhoneScreen(844, 390), true);
  assert.equal(isPhoneScreen(411, 914), true);
});

test('tablets and unfolded foldables rotate', () => {
  assert.equal(isPhoneScreen(820, 1180), false);
  assert.equal(isPhoneScreen(1180, 820), false);
  assert.equal(isPhoneScreen(600, 960), false);
  assert.equal(isPhoneScreen(673, 841), false);
});
