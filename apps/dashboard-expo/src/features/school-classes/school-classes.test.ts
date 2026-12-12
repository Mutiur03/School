/** School classes: API parse + PUT body, labels, and the Classes & Sections editor logic. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { schoolClassesSchema } from '@school/shared-schemas';
import { createApiClient } from '@/lib/api/client';
import {
  createSchoolClassesApi,
  parsePlatformSchoolClasses,
  parseSchoolClasses,
} from '@/lib/api/school-classes';
import { createPlatformApi } from '@/lib/api/platform';
import {
  addClass,
  changeSummary,
  classSectionLabel,
  copySectionsToAll,
  letterSections,
  sectionLocked,
  setBand,
  studentsInClass,
  type StudentCounts,
  missingClasses,
  nextSection,
  rowErrors,
  toPayload,
} from './model';

describe('school-classes api', () => {
  it('parses rows in class order and drops blank sections', () => {
    assert.deepEqual(
      parseSchoolClasses([
        { class: 6, sections: ['A', '', 'B'] },
        { class: 0, sections: null },
      ]),
      [
        { class: 0, sections: [] },
        { class: 6, sections: ['A', 'B'] },
      ],
    );
    assert.throws(() => parseSchoolClasses({}));
  });

  it('GETs the list at /api/school-classes; super admin GETs/PUTs it per school', async () => {
    const calls: { url: string; method: string; body: unknown }[] = [];
    const client = createApiClient({
      baseUrl: 'https://s.test',
      fetch: (async (url: RequestInfo | URL, init?: RequestInit) => {
        calls.push({
          url: String(url),
          method: init?.method ?? 'GET',
          body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        return new Response(JSON.stringify({ success: true, data: [] }), {
          headers: { 'content-type': 'application/json' },
        });
      }) as typeof fetch,
      auth: { getAccessToken: () => 't', refresh: async () => false, onSessionExpired: () => {} },
    });
    assert.deepEqual(await createSchoolClassesApi(client).list(), []);
    const platform = createPlatformApi(client);
    assert.deepEqual(await platform.listSchoolClasses(3), []);
    const body = [{ class: 1, name: null, name_bn: null, sections: [] }];
    await platform.saveSchoolClasses(3, body);
    assert.deepEqual(
      calls.map((c) => [c.method, new URL(c.url).pathname, c.body]),
      [
        ['GET', '/api/school-classes', undefined],
        ['GET', '/api/platform/schools/3/classes', undefined],
        ['PUT', '/api/platform/schools/3/classes', body],
      ],
    );
  });
});

describe('classes editor model', () => {
  it('adds a class in order and lists the grades not yet added', () => {
    const rows = addClass([{ class: 6, sections: ['A'] }], -2);
    assert.deepEqual(
      rows.map((r) => r.class),
      [-2, 6],
    );
    const missing = missingClasses(rows);
    assert.equal(missing.length, 13);
    assert.ok(!missing.includes(-2) && !missing.includes(6) && missing.includes(12));
  });

  it('labels a class with its section, omitting none/ALL', () => {
    assert.equal(classSectionLabel(9, 'A'), 'Class Nine A');
    assert.equal(classSectionLabel(0, ''), 'KG');
    assert.equal(classSectionLabel(6, 'ALL'), 'Class Six');
  });

  it('suggests the next free section letter', () => {
    assert.equal(nextSection([]), 'A');
    assert.equal(nextSection(['a', 'C']), 'B');
    assert.equal(
      nextSection(Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i))),
      '',
    );
  });

  it('builds a payload the shared schema accepts, and maps its errors to rows', () => {
    const body = toPayload([{ class: 1, sections: [' A '] }]);
    assert.deepEqual(body, [{ class: 1, sections: ['A'] }]);
    assert.ok(schoolClassesSchema.safeParse(body).success);

    const bad = schoolClassesSchema.safeParse([{ class: 2, sections: ['A', 'a'] }]);
    assert.ok(!bad.success);
    assert.deepEqual(Object.keys(rowErrors(bad.error.issues)), ['0']);
    const empty = schoolClassesSchema.safeParse([]);
    assert.ok(!empty.success);
    assert.equal(rowErrors(empty.error.issues)[-1], 'Add at least one class');
  });
});

describe('super-admin class editor', () => {
  const counts: StudentCounts = new Map<number, Record<string, number>>([
    [6, { A: 30 }],
    [1, { '': 4 }],
  ]);

  it('parses student counts per section, dropping zeros and junk', () => {
    assert.deepEqual(
      parsePlatformSchoolClasses([
        { class: 6, sections: ['A', 'B'], students: { A: 30, B: 0 } },
        { class: 1, sections: [], students: null },
      ]),
      [
        { class: 1, sections: [], students: {} },
        { class: 6, sections: ['A', 'B'], students: { A: 30 } },
      ],
    );
  });

  it('a new class copies the sections of the class below, else above', () => {
    const rows = [
      { class: 6, sections: ['A', 'B'] },
      { class: 9, sections: ['Science'] },
    ];
    assert.deepEqual(addClass(rows, 7)[1], { class: 7, sections: ['A', 'B'] });
    assert.deepEqual(addClass(rows, 1)[0], { class: 1, sections: ['A', 'B'] });
    assert.deepEqual(addClass([], 0), [{ class: 0, sections: [] }]);
  });

  it('locks sections and classes that have students', () => {
    assert.ok(sectionLocked(counts, 6, 'A'));
    assert.ok(!sectionLocked(counts, 6, 'B'));
    assert.equal(studentsInClass(counts, 6), 30);
    assert.equal(studentsInClass(counts, 7), 0);
  });

  it('band off keeps classes with students; band on adds the missing grades', () => {
    const rows = [
      { class: 6, sections: ['A'] },
      { class: 7, sections: ['A'] },
    ];
    assert.deepEqual(
      setBand(rows, [6, 7, 8, 9, 10], false, counts).map((r) => r.class),
      [6],
    );
    assert.deepEqual(
      setBand(rows, [6, 7, 8, 9, 10], true, counts).map((r) => r.class),
      [6, 7, 8, 9, 10],
    );
  });

  it('copies sections to every class, keeping sections that have students', () => {
    const out = copySectionsToAll(
      [
        { class: 6, sections: ['A', 'B'] },
        { class: 7, sections: ['X'] },
      ],
      letterSections(3),
      counts,
    );
    assert.deepEqual(out, [
      { class: 6, sections: ['A', 'B', 'C'] },
      { class: 7, sections: ['A', 'B', 'C'] },
    ]);
    assert.deepEqual(letterSections(0), []);
  });

  it('summarises the changes', () => {
    assert.deepEqual(
      changeSummary(
        [
          { class: 6, sections: ['A', 'B'] },
          { class: 10, sections: [] },
        ],
        [
          { class: 5, sections: [] },
          { class: 6, sections: ['A', 'C'] },
        ],
      ),
      ['Added Class Five', 'Class Six: added C; removed B', 'Removed Class Ten'],
    );
  });
});
