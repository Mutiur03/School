import { BadRequestException } from '@nestjs/common';
import { sanitizeCredentialUpdate } from './sms-credentials.sanitize.js';

/** Expects a 400 BadRequestException whose message matches. */
const bad400 = (re: RegExp) => (err: unknown) =>
  err instanceof BadRequestException && err.getStatus() === 400 && re.test(err.message);
const expectBad400 = (fn: () => unknown, re: RegExp) => {
  let thrown: unknown;
  try {
    fn();
  } catch (e) {
    thrown = e;
  }
  expect(bad400(re)(thrown)).toBe(true);
};

describe('sanitizeCredentialUpdate', () => {
  it('strips display-only fields that previously caused Prisma 500s', () => {
    const result = sanitizeCredentialUpdate({
      api_url: 'https://sms.example/api',
      sender_id: 'SCHOOL1',
      service_type: 'onecode',
      estimated_sms: null,
      balance_message: null,
      api_key_masked: '****1234',
    });
    expect(result).toEqual({
      api_url: 'https://sms.example/api',
      sender_id: 'SCHOOL1',
      service_type: 'onecode',
    });
    expect('estimated_sms' in result).toBe(false);
    expect('balance_message' in result).toBe(false);
    expect('api_key_masked' in result).toBe(false);
  });

  it('allows null service_type alone (clears / shared account)', () => {
    expect(sanitizeCredentialUpdate({ service_type: null })).toEqual({
      service_type: null,
    });
  });

  it('allows blank/whitespace service_type alone (clears to null)', () => {
    expect(sanitizeCredentialUpdate({ service_type: '   ' })).toEqual({
      service_type: null,
    });
    expect(sanitizeCredentialUpdate({ service_type: '' })).toEqual({
      service_type: null,
    });
  });

  it('rejects missing service_type when setting own api_key with 400', () => {
    expectBad400(
      () => sanitizeCredentialUpdate({ api_key: 'secret-key', sender_id: 'SCHOOL1' }),
      /service_type.*required/i,
    );
  });

  it('rejects blank/null service_type when setting own api_key with 400', () => {
    expectBad400(
      () =>
        sanitizeCredentialUpdate({
          api_key: 'secret-key',
          sender_id: 'SCHOOL1',
          service_type: null,
        }),
      /service_type.*required/i,
    );
    expectBad400(
      () =>
        sanitizeCredentialUpdate({
          api_key: 'secret-key',
          sender_id: 'SCHOOL1',
          service_type: '  ',
        }),
      /service_type.*required/i,
    );
  });

  it('allows blank sender_id without own api_key (clears to null)', () => {
    expect(
      sanitizeCredentialUpdate({
        api_url: '',
        sender_id: '',
        service_type: 'onecode',
      }),
    ).toEqual({
      api_url: '',
      sender_id: null,
      service_type: 'onecode',
    });
    expect(sanitizeCredentialUpdate({ sender_id: null })).toEqual({ sender_id: null });
  });

  it('rejects blank sender_id when setting own api_key with 400', () => {
    expectBad400(
      () =>
        sanitizeCredentialUpdate({
          api_key: 'secret-key',
          sender_id: '',
          service_type: 'onecode',
        }),
      /Sender ID/i,
    );
  });

  it('rejects blank api_key string with 400', () => {
    expectBad400(() => sanitizeCredentialUpdate({ api_key: '   ' }), /API key/i);
  });

  it('allows api_key null for shared-account switch', () => {
    expect(sanitizeCredentialUpdate({ api_key: null })).toEqual({ api_key: null });
  });

  it('keeps a valid own-account credential save payload', () => {
    expect(
      sanitizeCredentialUpdate({
        api_url: 'https://sms.example/api',
        sender_id: 'SCHOOL1',
        service_type: 'onecode',
        api_key: 'secret-key',
      }),
    ).toEqual({
      api_url: 'https://sms.example/api',
      sender_id: 'SCHOOL1',
      service_type: 'onecode',
      api_key: 'secret-key',
    });
  });
});
