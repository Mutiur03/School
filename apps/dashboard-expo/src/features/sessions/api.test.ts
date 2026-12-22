import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deviceKind, placeLine, signOutText, type LoginSession } from './api';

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

test('the sign-out question names this device', () => {
  const phone = session({ client: 'native', current: true });
  assert.equal(
    signOutText(2, phone),
    'They’ll need your password to sign in again. This phone stays signed in.',
  );
  assert.match(
    signOutText(1, session({ device: { os: 'Windows' } })),
    /^It’ll need .* This computer stays/,
  );
});

test('placeLine falls back to the address, then to the app alone', () => {
  assert.equal(placeLine(session({ location: 'Dhaka', ip: '1.2.3.4' })), 'Web browser · Dhaka');
  assert.equal(placeLine(session({ ip: '1.2.3.4' })), 'Web browser · 1.2.3.4');
  assert.equal(placeLine(session({ client: 'native' })), 'Mobile app');
});
