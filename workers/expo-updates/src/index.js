/**
 * Self-hosted expo-updates server (protocol v1), replacing EAS Update.
 *
 * R2 layout, one top-level folder per environment / channel (development | staging | production),
 * written by apps/dashboard-expo/scripts/publish-update.mjs:
 *   <channel>/latest/<runtimeVersion>/<platform>.json        manifest the apps get now
 *   <channel>/updates/<updateId>/manifest.json               every update ever published (kept)
 *   <channel>/updates/<updateId>/files/<sha256-base64url>    that update's bundle + assets
 *   <channel>/logs/<timestamp>-<event>-<updateId>.json       publish / rollback log
 * and, written by apps/dashboard-expo/scripts/release-apk.mjs after each native build:
 *   <channel>/apk/latest.json                                newest APK + oldest build still allowed
 *   <channel>/apk/builds/<runtimeVersion>.json               build number of each recorded binary
 *   <channel>/apk/<file>.apk                                 the APKs themselves
 *
 * GET /manifest                               latest manifest for the request's channel/runtime
 * GET /<channel>/updates/<updateId>/files/<h> immutable file (only this path shape is served)
 * GET /app-version?channel=&runtime=          is a newer binary out? (the app's update prompt)
 * GET /<channel>/apk/<file>.apk               an APK, with Range support so downloads resume
 *
 * Each manifest request is logged to Workers Logs (wrangler.toml [observability]), not R2:
 * a write per app launch would cost more than the whole server.
 */

// Header and path values become R2 keys: allow only safe characters (no "/" or "..").
const SAFE = /^[A-Za-z0-9._-]{1,128}$/;
const PLATFORMS = new Set(['android', 'ios']);
const FILE_PATH = /^\/([^/]+)\/updates\/([^/]+)\/files\/([^/]+)$/;
const APK_PATH = /^\/([^/]+)\/apk\/([^/]+\.apk)$/;
const APK_TYPE = 'application/vnd.android.package-archive';

/** R2 JSON object, or null when missing or unreadable. */
async function readJson(bucket, key) {
  const object = await bucket.get(key);
  if (!object) return null;
  try {
    return await object.json();
  } catch {
    return null;
  }
}

const int = (value) => (Number.isInteger(value) && value > 0 ? value : null);

/**
 * What the app needs to decide on a prompt. `latest: null` means no APK has been released on this
 * channel yet. `yours: null` means this binary's runtime was never recorded (a build from before
 * this endpoint): the app compares runtimes instead and never blocks it.
 */
async function appVersion(url, env) {
  const channel = url.searchParams.get('channel') ?? '';
  const runtime = url.searchParams.get('runtime') ?? '';
  if (!SAFE.test(channel) || !SAFE.test(runtime)) {
    return text(400, 'Missing or invalid channel / runtime');
  }
  const [latest, yours] = await Promise.all([
    readJson(env.UPDATES, `${channel}/apk/latest.json`),
    readJson(env.UPDATES, `${channel}/apk/builds/${runtime}.json`),
  ]);
  const file = typeof latest?.file === 'string' && SAFE.test(latest.file) ? latest.file : null;
  const body = {
    latest:
      latest && int(latest.build) && file
        ? {
            build: latest.build,
            runtime: typeof latest.runtime === 'string' ? latest.runtime : null,
            sizeBytes: int(latest.sizeBytes),
            notes: Array.isArray(latest.notes)
              ? latest.notes.filter((n) => typeof n === 'string').slice(0, 5)
              : [],
            url: `${url.origin}/${channel}/apk/${file}`,
          }
        : null,
    minSupported: int(latest?.minSupported) ?? 0,
    yours:
      yours && int(yours.build)
        ? { build: yours.build, selfInstall: yours.selfInstall === true }
        : null,
  };
  return new Response(JSON.stringify(body), {
    headers: {
      'content-type': 'application/json',
      // Short: a raised minSupported should reach phones within minutes.
      'cache-control': 'public, max-age=60',
    },
  });
}

/** An APK, whole or from a byte offset (the app resumes a dropped download with Range). */
async function apk(request, env, channel, name) {
  const key = `${channel}/apk/${name}`;
  const range = request.headers.get('range');
  let object;
  try {
    object = await env.UPDATES.get(key, range ? { range: request.headers } : undefined);
  } catch {
    // R2 refuses a range past the end (a stale partial file): tell the app the real size.
    const head = await env.UPDATES.head(key);
    if (!head) return text(404, 'Not found');
    return new Response(null, {
      status: 416,
      headers: { 'content-range': `bytes */${head.size}` },
    });
  }
  if (!object) return text(404, 'Not found');
  const headers = {
    'content-type': APK_TYPE,
    'accept-ranges': 'bytes',
    'content-disposition': `attachment; filename="${name}"`,
    // Each build has its own file name, so a file never changes.
    'cache-control': 'public, max-age=31536000, immutable',
    etag: object.httpEtag,
  };
  const r = object.range;
  if (range && r && typeof r.offset === 'number') {
    const length = typeof r.length === 'number' ? r.length : object.size - r.offset;
    if (r.offset >= object.size) {
      return new Response(null, {
        status: 416,
        headers: { 'content-range': `bytes */${object.size}` },
      });
    }
    return new Response(object.body, {
      status: 206,
      headers: {
        ...headers,
        'content-length': String(length),
        'content-range': `bytes ${r.offset}-${r.offset + length - 1}/${object.size}`,
      },
    });
  }
  return new Response(object.body, {
    headers: { ...headers, 'content-length': String(object.size) },
  });
}

const text = (status, body) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain' } });

export default {
  /** @param {Request} request @param {{ UPDATES: R2Bucket }} env */
  async fetch(request, env) {
    if (request.method !== 'GET') return text(405, 'Method not allowed');
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/app-version') return appVersion(url, env);

    const apkMatch = APK_PATH.exec(pathname);
    if (apkMatch && apkMatch.slice(1).every((part) => SAFE.test(part))) {
      return apk(request, env, apkMatch[1], apkMatch[2]);
    }

    if (pathname === '/manifest') {
      const platform = request.headers.get('expo-platform') ?? '';
      const runtime = request.headers.get('expo-runtime-version') ?? '';
      const channel = request.headers.get('expo-channel-name') ?? '';
      const log = (status) =>
        console.log(
          JSON.stringify({
            event: 'manifest-request',
            status,
            channel,
            runtime,
            platform,
            currentUpdateId: request.headers.get('expo-current-update-id'),
            embeddedUpdateId: request.headers.get('expo-embedded-update-id'),
          }),
        );

      if (request.headers.get('expo-protocol-version') !== '1') {
        log(400);
        return text(400, 'Unsupported expo-protocol-version');
      }
      if (!PLATFORMS.has(platform) || !SAFE.test(runtime) || !SAFE.test(channel)) {
        log(400);
        return text(
          400,
          'Missing or invalid expo-platform / expo-runtime-version / expo-channel-name',
        );
      }

      // Nothing published for this build yet: the app keeps running its embedded bundle.
      const manifest = await env.UPDATES.get(`${channel}/latest/${runtime}/${platform}.json`);
      log(manifest ? 200 : 404);
      if (!manifest) return text(404, 'No update for this channel and runtime');

      return new Response(manifest.body, {
        headers: {
          'content-type': 'application/json',
          'expo-protocol-version': '1',
          'expo-sfv-version': '0',
          'cache-control': 'private, max-age=0',
        },
      });
    }

    const match = FILE_PATH.exec(pathname);
    if (match && match.slice(1).every((part) => SAFE.test(part))) {
      const [, channel, updateId, hash] = match;
      const file = await env.UPDATES.get(`${channel}/updates/${updateId}/files/${hash}`);
      if (!file) return text(404, 'Not found');
      return new Response(file.body, {
        headers: {
          'content-type': file.httpMetadata?.contentType ?? 'application/octet-stream',
          'cache-control': 'public, max-age=31536000, immutable',
        },
      });
    }

    return text(404, 'Not found');
  },
};
