import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appBuildHeaders, nativeDeviceHeaders, webDeviceHeaders } from './device-info';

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

const uad = (platform: string, platformVersion: string, model = '') => ({
  userAgentData: {
    platform,
    getHighEntropyValues: async () => ({ platformVersion, model }),
  },
});

test('web (Chromium): Windows 11 is told apart from Windows 10 by platformVersion', async () => {
  assert.deepEqual(await webDeviceHeaders(uad('Windows', '15.0.0')), {
    'X-Device-Os': 'Windows 11',
  });
  assert.deepEqual(await webDeviceHeaders(uad('Windows', '10.0.0')), {
    'X-Device-Os': 'Windows 10',
  });
});

test('web (Chromium): real macOS version and Android model', async () => {
  assert.deepEqual(await webDeviceHeaders(uad('macOS', '14.2.1')), { 'X-Device-Os': 'macOS 14.2' });
  assert.deepEqual(await webDeviceHeaders(uad('Android', '14.0.0', 'Pixel 8')), {
    'X-Device-Os': 'Android 14',
    'X-Device-Name': 'Pixel 8',
  });
});

test('web without userAgentData (Firefox, Safari) or when the browser refuses: nothing', async () => {
  assert.deepEqual(await webDeviceHeaders({}), {});
  assert.deepEqual(await webDeviceHeaders(undefined), {});
  assert.deepEqual(
    await webDeviceHeaders({
      userAgentData: {
        platform: 'Windows',
        getHighEntropyValues: async () => {
          throw new Error('blocked');
        },
      },
    }),
    {},
  );
});

test('appBuildHeaders sends the channel, runtime and update id', () => {
  assert.deepEqual(
    appBuildHeaders({ channel: 'production', runtimeVersion: 'abc.123', updateId: 'u-1' }),
    { 'X-App-Channel': 'production', 'X-App-Runtime': 'abc.123', 'X-App-Update': 'u-1' },
  );
});

test('appBuildHeaders leaves out missing or unsafe values', () => {
  assert.deepEqual(
    appBuildHeaders({ channel: null, runtimeVersion: 'a b', updateId: undefined }),
    {},
  );
});
