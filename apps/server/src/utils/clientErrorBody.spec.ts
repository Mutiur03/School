import { buildClientErrorBody } from './clientErrorBody.js';

describe('buildClientErrorBody', () => {
  it('HttpException(400) body has message/errors but never stack or path frames', () => {
    const err = new Error('title, start_date, and end_date are required');
    // Simulate a real Node stack with workspace + .ts frames (what used to leak).
    err.stack = [
      'Error: title, start_date, and end_date are required',
      '    at <anonymous> (/workspace/school/server/src/modules/holiday/holiday.controller.ts:12:13)',
      '    at <anonymous> (/workspace/school/server/src/utils/asyncHandler.ts:6:21)',
      '    at Layer.handle [as handle_request] (/workspace/school/server/node_modules/express/lib/router/layer.js:95:5)',
    ].join('\n');

    const body = buildClientErrorBody(err.message, []);
    const serialized = JSON.stringify(body);

    expect(body.success).toBe(false);
    expect(body.message).toBe('title, start_date, and end_date are required');
    expect(body.errors).toEqual([]);
    // Safe mirror for dashboard clients that read response.data.error
    expect(body.error).toBe(body.message);

    expect(serialized.includes('stack')).toBe(false);
    expect(serialized.includes('/workspace')).toBe(false);
    expect(serialized.includes('.ts:')).toBe(false);
    expect(serialized.includes('node_modules')).toBe(false);
    expect(serialized.includes(err.stack!)).toBe(false);
    expect('stack' in body).toBe(false);
  });

  it('never copies Error.stack even when NODE_ENV is development', () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      const err = new Error('validation failed');
      err.stack = 'Error: validation failed\n    at boom (/workspace/app/file.ts:1:1)';
      const body = buildClientErrorBody(err.message, []);
      const serialized = JSON.stringify(body);
      expect(serialized.includes('/workspace')).toBe(false);
      expect(serialized.includes('.ts:')).toBe(false);
      expect(body.error).toBe('validation failed');
    } finally {
      process.env.NODE_ENV = prev;
    }
  });

  it('preserves errors array without leaking internals', () => {
    const body = buildClientErrorBody('Invalid input', [{ path: 'title', message: 'Required' }]);
    expect(body.errors).toEqual([{ path: 'title', message: 'Required' }]);
    expect(JSON.stringify(body).includes('/workspace')).toBe(false);
  });
});
