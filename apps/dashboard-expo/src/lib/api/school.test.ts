import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ApiClient } from './client';
import { createSchoolApi, parseWeeklyOffDays, SCHOOL_PATHS } from './school';

describe('school weekly off days', () => {
  it('parses the setting, falling back to Friday and Saturday', () => {
    assert.deepEqual(parseWeeklyOffDays({ weeklyOffDays: [6, 0] }), [0, 6]);
    assert.deepEqual(parseWeeklyOffDays({ weeklyOffDays: [] }), []);
    assert.deepEqual(parseWeeklyOffDays({ weeklyOffDays: [5, 5, 9, -1, 1.5, '6'] }), [5]);
    assert.deepEqual(parseWeeklyOffDays({ name: 'Old school' }), [5, 6]);
    assert.deepEqual(parseWeeklyOffDays(null), [5, 6]);
  });

  it('reads with GET /api/school (no sign-in) and saves with PATCH /api/school', async () => {
    const calls: [string, string, unknown, unknown][] = [];
    const client = {
      get: async (path: string, opts: unknown) => {
        calls.push(['GET', path, undefined, opts]);
        return { id: 1, weeklyOffDays: [5, 6] };
      },
      patch: async (path: string, body: unknown) => {
        calls.push(['PATCH', path, body, undefined]);
        return { weeklyOffDays: [0] };
      },
    } as unknown as ApiClient;
    const api = createSchoolApi(client);
    assert.deepEqual(await api.getWeeklyOffDays(), [5, 6]);
    assert.deepEqual(await api.setWeeklyOffDays([0]), [0]);
    assert.equal(calls[0]![1], SCHOOL_PATHS.publicInfo);
    assert.deepEqual(calls[0]![3], { auth: false, signal: undefined });
    assert.deepEqual(calls[1], ['PATCH', '/api/school', { weeklyOffDays: [0] }, undefined]);
  });
});
