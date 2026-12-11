// node --test workers/edge/src/auth-proxy.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LOGOUT_PATH,
  REFRESH_PATH,
  attachClearedCookies,
  attachRefreshCookie,
  isNativeClientRequest,
  tryHandleAuthSession,
} from './auth-proxy.js';

const req = (path, headers = {}, body = '{}') =>
  new Request(`https://alpha-dashboard.example.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });

const run = async (request) => {
  let forwarded = null;
  const res = await tryHandleAuthSession({
    request,
    pathname: new URL(request.url).pathname,
    headers: new Headers(request.headers),
    cookies: {},
    origin: null,
    corsHeaders: new Headers(),
    forward: async (r, h) => {
      forwarded = h;
      return new Response(
        JSON.stringify({ success: true, data: { accessToken: 'a', refreshToken: 'r', user: {} } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    },
  });
  return { res, forwarded };
};

test('isNativeClientRequest', () => {
  assert.equal(isNativeClientRequest(req('/x', { 'x-client': 'native' })), true);
  assert.equal(isNativeClientRequest(req('/x', { 'x-client': 'Native ' })), true);
  assert.equal(isNativeClientRequest(req('/x')), false);
  assert.equal(
    isNativeClientRequest(req('/x', { 'x-client': 'native', 'sec-fetch-mode': 'cors' })),
    false,
  );
  assert.equal(
    isNativeClientRequest(req('/x', { 'x-client': 'native', 'sec-fetch-site': 'same-origin' })),
    false,
  );
});

test('native login/refresh/logout pass through untouched (null = plain proxy)', async () => {
  for (const path of [
    '/api/auth/admin/sessions',
    '/api/auth/sessions/refresh',
    '/api/auth/sessions',
  ]) {
    const { res, forwarded } = await run(req(path, { 'x-client': 'native' }));
    assert.equal(res, null, path);
    assert.equal(forwarded, null, path);
  }
});

test('web login still strips the refresh token from the body into a cookie', async () => {
  const { res } = await run(req('/api/auth/admin/sessions'));
  const body = await res.json();
  assert.deepEqual(Object.keys(body.data).sort(), ['accessToken', 'user']);
  assert.match(res.headers.get('set-cookie'), /refresh_token=r/);
});

test('browser pretending to be native gets the web cookie flow', async () => {
  const { res } = await run(
    req('/api/auth/admin/sessions', { 'x-client': 'native', 'sec-fetch-mode': 'cors' }),
  );
  const body = await res.json();
  assert.equal(body.data.refreshToken, undefined);
});

// RFC 6265 path-match: a cookie is sent only to the same path or below it.
const sentTo = (cookiePath, requestPath) =>
  requestPath === cookiePath || requestPath.startsWith(`${cookiePath}/`);
const cookiePathOf = (setCookies, name, value) =>
  setCookies.find((c) => c.startsWith(`${name}=${value}`))?.match(/Path=([^;]+)/)?.[1];

test('refresh cookie is sent on both refresh and logout (logout needs the token to delete the session)', () => {
  const headers = new Headers();
  attachRefreshCookie(headers, 'tok');
  const path = cookiePathOf(headers.getSetCookie(), 'refresh_token', 'tok');
  assert.ok(sentTo(path, REFRESH_PATH), `refresh not under ${path}`);
  assert.ok(sentTo(path, LOGOUT_PATH), `logout not under ${path}`);
});

test('a new refresh cookie also clears the old narrow-path one, so a stale copy is never sent', () => {
  const headers = new Headers();
  attachRefreshCookie(headers, 'tok');
  const cleared = headers
    .getSetCookie()
    .filter((c) => c.startsWith('refresh_token=;') && /Max-Age=0/.test(c))
    .map((c) => c.match(/Path=([^;]+)/)?.[1]);
  assert.deepEqual(cleared, [REFRESH_PATH]);
});

test('logout clears the refresh cookie at the current and the old path', () => {
  const headers = new Headers();
  attachClearedCookies(headers);
  const paths = headers
    .getSetCookie()
    .filter((c) => c.startsWith('refresh_token=;'))
    .map((c) => c.match(/Path=([^;]+)/)?.[1])
    .sort();
  assert.deepEqual(paths, [LOGOUT_PATH, REFRESH_PATH].sort());
});

test('web logout forwards the refresh token from the cookie to the backend', async () => {
  let forwarded = null;
  const request = new Request(`https://alpha-dashboard.example.test${LOGOUT_PATH}`, {
    method: 'DELETE',
  });
  await tryHandleAuthSession({
    request,
    pathname: LOGOUT_PATH,
    headers: new Headers(request.headers),
    cookies: { refresh_token: 'tok' },
    origin: null,
    corsHeaders: new Headers(),
    forward: async (r, h) => {
      forwarded = h;
      return new Response('{}', { status: 200 });
    },
  });
  assert.equal(forwarded.get('cookie'), 'refreshToken=tok');
});
