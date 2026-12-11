import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deviceKind, type LoginSession } from './api';

const session = (over: Partial<LoginSession>): LoginSession => ({
  id: 'x',
  device: null,
  ip: null,
  location: null,
  created_at: '',
  last_used_at: '',
  client: 'web',
  current: false,
  ...over,
});

test('deviceKind picks the icon bucket', () => {
  assert.equal(deviceKind(session({ device: { type: 'tablet', os: 'iOS' } })), 'tablet');
  assert.equal(deviceKind(session({ device: { type: 'mobile', browser: 'Chrome' } })), 'phone');
  assert.equal(deviceKind(session({ client: 'native' })), 'phone');
  assert.equal(deviceKind(session({ device: { browser: 'Chrome', os: 'Windows' } })), 'desktop');
  assert.equal(deviceKind(session({})), 'unknown');
});
