/**
 * Boots the whole stack the e2e specs drive, from Playwright's globalSetup (webServer can't be
 * used: it starts before globalSetup, and the DB must be migrated + seeded first):
 *  1. reuses the server's http-spec setup: separate `<db>_test` DB as the RLS-restricted role,
 *     Redis db 15, fake R2/SMS server (apps/server/scripts/test/http-global-setup.mjs)
 *  2. seeds school `e2e` (seed.mjs)
 *  3. starts the Nest API on E2E_API_PORT
 *  4. exports Expo web once (single-page) and serves it on E2E_WEB_PORT (static-server.mjs)
 * The app talks to the API via the `dev-override` tenant (EXPO_PUBLIC_DEV_TENANT_HOST), so no
 * DNS/hosts tricks are needed. Only Postgres + Redis must be running.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { API_PORT, SCHOOL_HOST } from './constants.mjs';
import { expoDir, serverDir, webDir } from './paths.mjs';
import { seedSchool } from './seed.mjs';
import { serveWeb } from './static-server.mjs';

async function waitFor(url, label, ms = 120_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`e2e: ${label} did not come up at ${url} within ${ms / 1000}s`);
}

function exportWeb() {
  const exp = spawnSync(
    'pnpm',
    ['exec', 'expo', 'export', '--platform', 'web', '--output-dir', webDir, '--clear'],
    {
      cwd: expoDir,
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: {
        ...process.env,
        APP_ENV: 'local',
        EXPO_PUBLIC_APP_ENV: 'local',
        EXPO_PUBLIC_API_BASE_URL: '',
        EXPO_PUBLIC_DIRECTORY_URL: '',
        EXPO_PUBLIC_DEV_TENANT_HOST: SCHOOL_HOST,
        EXPO_PUBLIC_CDN_URL: 'http://cdn.local',
        EXPO_PUBLIC_APP_ROLE: 'super_admin',
        CI: '1',
      },
    },
  );
  if (exp.status !== 0) throw new Error('e2e: expo export failed');
}

export async function startStack() {
  // Shots branch: the API is mocked in the browser, so only the web build is served.
  exportWeb();
  const shotsWeb = await serveWeb();
  return async () => shotsWeb.close();
  // eslint-disable-next-line no-unreachable
  // Mutates process.env (DATABASE_URL, REDIS_DB, ...) for the API child below.
  const setup = await import(
    pathToFileURL(path.join(serverDir, 'scripts/test/http-global-setup.mjs')).href
  );
  await setup.default();
  await seedSchool(process.env.DIRECT_URL);

  const api = spawn(
    process.execPath,
    [
      '--import',
      '@swc-node/register/esm-register',
      '--import',
      './src/instrument.ts',
      'src/main.ts',
    ],
    {
      cwd: serverDir,
      env: { ...process.env, PORT: String(API_PORT) },
      stdio: process.env.TEST_LOGS ? 'inherit' : 'ignore',
    },
  );
  api.on('exit', (code) => code && console.error(`e2e: API exited with ${code}`));

  // E2E_REUSE_BUILD=1 skips the (slow) export when a bundle already exists.
  if (!(process.env.E2E_REUSE_BUILD && fs.existsSync(path.join(webDir, 'index.html')))) {
    exportWeb();
  }
  const web = await serveWeb();
  await waitFor(`http://127.0.0.1:${API_PORT}/api/health`, 'API');

  return async function stopStack() {
    web.close();
    api.kill();
    await globalThis.__FAKE_R2_SMS__?.close();
  };
}
