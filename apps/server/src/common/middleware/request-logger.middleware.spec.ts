import { describe, expect, it } from '@jest/globals';
import { redact, toLoggable } from './request-logger.middleware.js';

describe('request logger body capture', () => {
  it('redacts sensitive keys at any depth, including arrays', () => {
    expect(
      redact({
        a: 1,
        password: 'x',
        nested: { accessToken: 't', list: [{ refresh_token: 'r', ok: 1 }] },
      }),
    ).toEqual({
      a: 1,
      password: '[REDACTED]',
      nested: { accessToken: '[REDACTED]', list: [{ refresh_token: '[REDACTED]', ok: 1 }] },
    });
  });

  it('parses small JSON bodies and redacts them', () => {
    const raw = JSON.stringify({ success: true, data: { token: 'abc', name: 'Rahim' } });
    expect(toLoggable(raw, Buffer.byteLength(raw))).toEqual({
      success: true,
      data: { token: '[REDACTED]', name: 'Rahim' },
    });
  });

  it('truncates big bodies and still masks secrets in the raw prefix', () => {
    const raw = '{"token":"abc","rows":"' + 'x'.repeat(9000);
    const out = toLoggable(raw, 20_000) as string;
    expect(out).toContain('"token":"[REDACTED]"');
    expect(out).not.toContain('abc');
    expect(out).toContain('truncated, 20000 bytes total');
  });

  it('returns undefined for an empty body', () => {
    expect(toLoggable('', 0)).toBeUndefined();
  });
});
