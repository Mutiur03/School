/**
 * Offer a native build to installed apps (the in-app "new version" prompt, src/features/app-update).
 *
 *   node scripts/release-apk.mjs publish <path/to/app.apk>   # after a native build in CI
 *   node scripts/release-apk.mjs min-supported <build|0>     # block builds below <build>; 0 = none
 *   node scripts/release-apk.mjs has-build                   # exit 0 if a build has this runtime
 *
 * Needs the build's APP_ENV / EXPO_PUBLIC_* (they pick the channel and feed the runtime version),
 * ANDROID_VERSION_CODE (the build number), and CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID.
 * RELEASE_NOTES (optional): up to 5 lines shown under "What's new"; leave empty for none.
 *
 * `publish` uploads the APK, records this binary's runtime version → build number (selfInstall:
 * this binary can install updates itself, REQUEST_INSTALL_PACKAGES in app.config.ts), and points
 * <channel>/apk/latest.json at it, keeping the current minSupported. R2 layout:
 * workers/expo-updates/src/index.js.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BUCKET = 'school-expo-updates';
const CHANNELS = { staging: 'staging', production: 'production' };

const [mode, arg] = process.argv.slice(2);
if (mode !== 'has-build' && ((mode !== 'publish' && mode !== 'min-supported') || !arg)) {
  throw new Error('usage: release-apk.mjs publish <apk> | min-supported <build> | has-build');
}
const channel = CHANNELS[process.env.APP_ENV ?? ''];
if (!channel) throw new Error('APP_ENV must be staging or production');

const appDir = path.resolve(import.meta.dirname, '..');
const wrangler = path.resolve(
  appDir,
  '../../workers/expo-updates/node_modules/wrangler/bin/wrangler.js',
);

function wranglerRun(args, capture = false) {
  const result = spawnSync(process.execPath, [wrangler, ...args], {
    cwd: appDir,
    encoding: 'utf8',
    stdio: ['ignore', capture ? 'pipe' : 'inherit', capture ? 'ignore' : 'inherit'],
    maxBuffer: 16 * 1024 * 1024,
  });
  return result;
}

function put(key, file, contentType) {
  const r = wranglerRun([
    'r2',
    'object',
    'put',
    `${BUCKET}/${key}`,
    '--file',
    file,
    '--content-type',
    contentType,
    '--remote',
  ]);
  if (r.status !== 0) throw new Error(`upload failed: ${key}`);
}

function putJson(key, value) {
  const file = path.join(tmpdir(), `release-apk-${path.basename(key)}`);
  writeFileSync(file, JSON.stringify(value, null, 2));
  put(key, file, 'application/json');
}

/** null when the object does not exist yet. */
function getJson(key) {
  const r = wranglerRun(['r2', 'object', 'get', `${BUCKET}/${key}`, '--pipe', '--remote'], true);
  if (r.status !== 0 || !r.stdout) return null;
  try {
    return JSON.parse(r.stdout);
  } catch {
    return null;
  }
}

const latestKey = `${channel}/apk/latest.json`;

/** This checkout's runtime version (the native fingerprint, with this APP_ENV / EXPO_PUBLIC_*). */
function resolveRuntime() {
  const resolved = spawnSync(
    process.execPath,
    [
      path.join(appDir, 'node_modules/expo-updates/bin/cli.js'),
      'runtimeversion:resolve',
      '--platform',
      'android',
    ],
    { cwd: appDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
  );
  if (resolved.status !== 0) throw new Error('runtimeversion:resolve failed');
  return JSON.parse(resolved.stdout).runtimeVersion;
}

// Has a build of this runtime been released? An update for any other runtime reaches no app.
if (mode === 'has-build') {
  const runtimeVersion = resolveRuntime();
  const found = getJson(`${channel}/apk/builds/${runtimeVersion}.json`);
  console.log(
    found
      ? `${channel}: build ${found.build} has runtime ${runtimeVersion}.`
      : `${channel}: no build has runtime ${runtimeVersion}.`,
  );
  process.exit(found ? 0 : 1);
}

if (mode === 'min-supported') {
  const build = Number(arg);
  if (!Number.isInteger(build) || build < 0) throw new Error('min-supported: a build number or 0');
  const latest = getJson(latestKey);
  if (!latest) throw new Error(`No APK released on ${channel} yet: publish one first.`);
  if (build > latest.build) {
    throw new Error(`min-supported ${build} is above the newest build (${latest.build}).`);
  }
  putJson(latestKey, { ...latest, minSupported: build });
  console.log(
    build
      ? `${channel}: builds below ${build} must update before they can be used.`
      : `${channel}: no build is blocked.`,
  );
  process.exit(0);
}

const apkPath = path.resolve(arg);
const build = Number(process.env.ANDROID_VERSION_CODE);
if (!Number.isInteger(build) || build <= 0) throw new Error('ANDROID_VERSION_CODE is not set');

const runtimeVersion = resolveRuntime();

const sizeBytes = statSync(apkPath).size;
const sha256 = createHash('sha256').update(readFileSync(apkPath)).digest('hex');
const file = `dashboard-expo-${channel}-${build}.apk`;
const notes = (process.env.RELEASE_NOTES ?? '')
  .split(/\r?\n|\|/)
  .map((line) => line.trim())
  .filter(Boolean)
  .slice(0, 5);
const at = new Date().toISOString();

put(`${channel}/apk/${file}`, apkPath, 'application/vnd.android.package-archive');
putJson(`${channel}/apk/builds/${runtimeVersion}.json`, {
  build,
  runtimeVersion,
  selfInstall: true,
  commit: process.env.GITHUB_SHA ?? null,
  run: process.env.GITHUB_RUN_ID ?? null,
  at,
});
const previous = getJson(latestKey);
putJson(latestKey, {
  build,
  runtime: runtimeVersion,
  sizeBytes,
  sha256,
  file,
  notes,
  minSupported: previous?.minSupported ?? 0,
  at,
});
console.log(`${channel}: build ${build} (${runtimeVersion}, ${sizeBytes} bytes) is now offered.`);
