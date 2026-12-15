import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountMenuMetrics, navMetrics, navSearchSize } from './nav-metrics';
import { MENU_FIELD_HEIGHT } from '@/components/ui/control-spec';

test('touch rows are 44px with 42px dropdown links and 15px text', () => {
  const m = navMetrics(true);
  assert.equal(m.row, 44);
  assert.equal(m.child, 42);
  assert.equal(m.font, 15);
  assert.equal(m.childFont, 14.5);
  assert.equal(m.accountRow, 52);
});

test('mouse rows are 38px with 34px dropdown links and 14px text', () => {
  const m = navMetrics(false);
  assert.equal(m.row, 38);
  assert.equal(m.child, 34);
  assert.equal(m.font, 14);
  assert.equal(m.childFont, 13.5);
  assert.equal(m.accountRow, 48);
});

test('search field is 40px on phones, 42px on tablets, 36px with a mouse', () => {
  assert.equal(MENU_FIELD_HEIGHT[navSearchSize(true, true)], 40);
  assert.equal(MENU_FIELD_HEIGHT[navSearchSize(true, false)], 42);
  assert.equal(MENU_FIELD_HEIGHT[navSearchSize(false, false)], 36);
});

test('account menu rows: 48px sheet, 46px touch popover, 38px mouse popover', () => {
  assert.deepEqual(accountMenuMetrics('sheet', true), { row: 48, font: 15, radius: 10 });
  assert.deepEqual(accountMenuMetrics('dropup', true), { row: 46, font: 15, radius: 8 });
  assert.deepEqual(accountMenuMetrics('dropdown', false), { row: 38, font: 14, radius: 8 });
});
