import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import appConfig from '../../app.config';

const requireCjs = createRequire(import.meta.url);
const { forceLightNightMode } = requireCjs('../../plugins/withLightOnlyAndroid') as {
  forceLightNightMode: (src: string) => string;
};

const config = appConfig({ config: {} } as Parameters<typeof appConfig>[0]);
const plugins = config.plugins ?? [];

test('the splash has no dark variant (the app is light only)', () => {
  const splash = plugins.find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen');
  assert.ok(Array.isArray(splash), 'expo-splash-screen plugin missing');
  const options = (splash as unknown[])[1] as Record<string, unknown>;
  assert.equal(options.backgroundColor, '#ffffff');
  assert.equal(options.dark, undefined);
  assert.equal(config.userInterfaceStyle, 'light');
});

test('Android is pinned to light mode at startup', () => {
  assert.ok(plugins.includes('./plugins/withLightOnlyAndroid'));
});

// Shape of the Expo SDK template's MainApplication.kt (trimmed).
const MAIN_APPLICATION = `package com.example

import android.app.Application

class MainApplication : Application(), ReactApplication {
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
  }
}
`;

test('forceLightNightMode sets light mode right after super.onCreate(), once', () => {
  const out = forceLightNightMode(MAIN_APPLICATION);
  assert.match(
    out,
    /^package com\.example\n\nimport androidx\.appcompat\.app\.AppCompatDelegate\n/,
  );
  assert.match(
    out,
    /super\.onCreate\(\)\n {4}AppCompatDelegate\.setDefaultNightMode\(AppCompatDelegate\.MODE_NIGHT_NO\)\n {4}loadReactNative/,
  );
  assert.equal(forceLightNightMode(out), out);
});

test('forceLightNightMode fails loudly when the template changes', () => {
  assert.throws(() => forceLightNightMode('package com.example\n\nclass MainApplication\n'));
});
