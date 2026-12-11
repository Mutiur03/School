import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nativeDeviceHeaders } from './device-info';

test('android: brand + model, release as OS, no doubled brand', () => {
  assert.deepEqual(
    nativeDeviceHeaders({
      OS: 'android',
      Version: 34,
      constants: { Brand: 'google', Model: 'Pixel 8', Release: '14' },
    }),
    { 'X-Device-Name': 'google Pixel 8', 'X-Device-Os': 'Android 14', 'X-Device-Type': 'mobile' },
  );
  assert.equal(
    nativeDeviceHeaders({
      OS: 'android',
      Version: 34,
      constants: { Brand: 'samsung', Model: 'samsung SM-S911B', Release: '14' },
    })['X-Device-Name'],
    'samsung SM-S911B',
  );
});

test('ios: iPhone or iPad from the idiom, osVersion as OS', () => {
  assert.deepEqual(
    nativeDeviceHeaders({
      OS: 'ios',
      Version: '17.2',
      constants: { interfaceIdiom: 'pad', osVersion: '17.2' },
    }),
    { 'X-Device-Name': 'iPad', 'X-Device-Os': 'iOS 17.2', 'X-Device-Type': 'tablet' },
  );
  assert.equal(
    nativeDeviceHeaders({ OS: 'ios', Version: '17.2', constants: { interfaceIdiom: 'phone' } })[
      'X-Device-Name'
    ],
    'iPhone',
  );
});

test('web sends nothing; odd characters are stripped', () => {
  assert.deepEqual(nativeDeviceHeaders({ OS: 'web', Version: 0 }), {});
  assert.equal(
    nativeDeviceHeaders({
      OS: 'android',
      Version: 30,
      constants: { Brand: 'x\u0000y', Model: 'Ünï 1', Release: '11' },
    })['X-Device-Name'],
    'xy n 1',
  );
});
