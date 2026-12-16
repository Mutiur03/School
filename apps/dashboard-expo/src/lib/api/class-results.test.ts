import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classResultsPath, parseClassResults } from './class-results';
import { createApiClient } from './client';
import { createMarksApi } from './marks';

describe('class results', () => {
  it('parses defensively', () => {
    const r = parseClassResults(
      {
        subjects: [{ id: 1, name: 'Bangla', full: 100, continuous: 'yes' }],
        students: [
          {
            enrollmentId: 7,
            studentId: 3,
            roll: 4,
            name: 'Anika',
            section: 'A',
            group: null,
            state: 'weird',
            total: 80,
            full: 100,
            gpa: '5',
            grade: 'A+',
            position: null,
            failed: ['Math', 2],
            missing: [],
            subjects: [
              {
                id: 1,
                name: 'Bangla',
                full: 100,
                mark: null,
                lg: null,
                gp: null,
                parts: [{ label: 'CQ', mark: 50 }, 'x'],
                fourth: 1,
              },
            ],
          },
        ],
      },
      '/x',
    );
    assert.equal(r.subjects[0]!.continuous, false);
    const s = r.students[0]!;
    assert.equal(s.state, 'missing');
    assert.deepEqual(s.failed, ['Math']);
    assert.equal(s.subjects[0]!.mark, null);
    assert.equal(s.subjects[0]!.fourth, false);
    assert.deepEqual(s.subjects[0]!.parts, [{ label: 'CQ', mark: 50 }]);
  });

  it('rejects a non-object', () => {
    assert.throws(() => parseClassResults(null, '/x'));
  });

  it('asks for the class, year, exam and section', async () => {
    const urls: string[] = [];
    const api = createMarksApi(
      createApiClient({
        baseUrl: 'https://s.test',
        fetch: (async (url: RequestInfo | URL) => {
          urls.push(String(url));
          return new Response(
            JSON.stringify({ success: true, data: { subjects: [], students: [] } }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }) as typeof fetch,
      }),
    );
    const r = await api.classResults({ cls: 9, year: 2026, exam: 'Half Yearly', section: 'B' });
    assert.deepEqual(r, { subjects: [], students: [] });
    assert.equal(classResultsPath(9), '/api/marksheets/classes/9/results');
    const u = new URL(urls[0]!);
    assert.equal(u.pathname, '/api/marksheets/classes/9/results');
    assert.equal(u.searchParams.get('year'), '2026');
    assert.equal(u.searchParams.get('exam'), 'Half Yearly');
    assert.equal(u.searchParams.get('section'), 'B');
  });
});
