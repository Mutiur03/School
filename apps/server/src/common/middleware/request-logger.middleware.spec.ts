import { describe, expect, it } from '@jest/globals';
import { loggableBody, loggableError, redact } from './request-logger.middleware.js';

describe('request logger redaction', () => {
  it('redacts credentials at any depth, including arrays', () => {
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

  it.each([
    'code',
    'access_code',
    'father_phone',
    'whatsapp_number',
    'birth_reg_no',
    'birthRegNo',
    'father_nid',
    'present_village_road',
    'permanent_district',
    'address',
    'email',
    'search',
  ])('redacts %s (query strings too)', (key) => {
    expect(redact({ [key]: '01711111111', page: '2' })).toEqual({ [key]: '[REDACTED]', page: '2' });
  });
});

describe('request bodies', () => {
  it('a route that is not listed logs nothing of its body', () => {
    for (const path of [
      '/api/admission-forms',
      '/api/registrations/class-6',
      '/api/students',
      '/api/auth/student/password-reset/verify',
      '/api/marks',
    ]) {
      expect(loggableBody(path, { student_name_en: 'Rahim', code: '123456' })).toBeUndefined();
    }
  });

  it('a listed route logs its listed fields only', () => {
    expect(
      loggableBody('/api/exams', {
        exams: [{ exam_type_id: 3, exam_year: 2026, levels: [6, 7], note: 'call 01711111111' }],
        extra: 'x',
      }),
    ).toEqual({ exams: [{ exam_type_id: 3, exam_year: 2026, levels: [6, 7] }] });
  });

  it('an empty body logs nothing', () => {
    expect(loggableBody('/api/exams', {})).toBeUndefined();
    expect(loggableBody('/api/exams', undefined)).toBeUndefined();
  });
});

describe('error responses', () => {
  it('keeps the message and the field names, never values or data', () => {
    const raw = JSON.stringify({
      success: false,
      message: 'Duplicate information found',
      errors: [{ field: 'birthRegNo', message: '20141234567890123 already exists' }],
      data: { father_phone: '01711111111' },
    });
    expect(loggableError(raw)).toEqual({
      message: 'Duplicate information found',
      fields: ['birthRegNo'],
    });
  });

  it('ignores a body it cannot parse', () => {
    expect(loggableError('{"message":"cut')).toBeUndefined();
  });
});
