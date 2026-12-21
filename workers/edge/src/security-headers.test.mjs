// node --test workers/edge/src/security-headers.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { SECURITY_HEADERS, withSecurityHeaders } from './security-headers.js';

test('adds every header and keeps status, body and cookies', async () => {
  const headers = new Headers({ 'content-type': 'text/plain' });
  headers.append('set-cookie', 'a=1');
  headers.append('set-cookie', 'b=2');
  const res = withSecurityHeaders(new Response('hi', { status: 401, headers }));
  assert.equal(res.status, 401);
  assert.equal(await res.text(), 'hi');
  assert.deepEqual(res.headers.getSetCookie(), ['a=1', 'b=2']);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    assert.equal(res.headers.get(name), value);
  }
});

test('keeps what the origin already sent', () => {
  const policy = "default-src 'self'; frame-ancestors 'none'";
  const res = withSecurityHeaders(
    new Response(null, { status: 204, headers: { 'content-security-policy': policy } }),
  );
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('content-security-policy'), policy);
});

test('returns a WebSocket handshake untouched', () => {
  const handshake = { status: 101, webSocket: {} };
  assert.equal(withSecurityHeaders(handshake), handshake);
});
