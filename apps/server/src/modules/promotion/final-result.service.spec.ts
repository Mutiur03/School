import zlib from 'node:zlib';
import { jest } from '@jest/globals';
import type { PrismaClient } from '@/generated/prisma/client.js';

type Fn = (...args: any[]) => Promise<any>;

// Header + session loaders are covered elsewhere; stub them so this spec only exercises the PDF build.
const loadSchoolHeader = jest.fn<Fn>().mockResolvedValue({
  name: 'Test School',
  place: 'Panchbibi, Joypurhat',
  isGov: false,
});
const loadSessionResults = jest.fn<Fn>();
jest.unstable_mockModule('../../common/school-pdf.js', () => ({ loadSchoolHeader }));
jest.unstable_mockModule('./session-results.js', () => ({
  loadSessionResults,
  officialResult: (r: { saved: { status: string } }) => r.saved.status,
  resultLabel: (r: { saved: { status: string; failCount: number } }) =>
    r.saved.status === 'Passed' && r.saved.failCount > 0 ? 'C. Passed' : r.saved.status,
}));
const { FinalResultService } = await import('./final-result.service.js');

const findMany = jest.fn<Fn>();
const prisma = {
  student_enrollments: { findMany },
  exams: { findMany: jest.fn<Fn>().mockResolvedValue([]) },
} as unknown as PrismaClient;
const schoolClasses = {
  findAll: async () => [6, 7, 8, 9, 10].map((c) => ({ class: c, sections: ['A', 'B'] })),
};
const service = new FinalResultService(prisma, schoolClasses as any);

const result = (enrollmentId: number, classLevel: number, position: number) => ({
  enrollmentId,
  classLevel,
  group: null,
  position,
  held: false,
  studentName: `Student ${enrollmentId}`,
  section: 'A',
  roll: position,
  gpa: 4.5,
  totalMarks: 500 + position,
  grandTotal: 550 + position,
  failCount: 0,
  saved: { status: 'Passed', merit: position, failCount: 0 },
});

beforeEach(() => jest.clearAllMocks());

test('builds a PDF from finalized results (many rows → multiple pages)', async () => {
  const results = Array.from({ length: 80 }, (_, i) => result(i + 1, 6, i + 1));
  loadSessionResults.mockResolvedValue({ results });
  findMany.mockResolvedValue(
    results.map((r) => ({
      id: r.enrollmentId,
      class: 6,
      status: 'Passed',
      final_merit: r.position,
      next_year_roll: r.position,
      next_year_section: 'A',
    })),
  );

  const pdf = await service.generate(7, 2025);

  expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  expect(findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { school_id: 7, year: 2025, student: { available: true } },
    }),
  );
  expect(loadSchoolHeader).toHaveBeenCalledWith(prisma, 7);
  expect(loadSessionResults).toHaveBeenCalledWith(prisma, 7, 2025);
  expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(1);
});

test('no results still produces a PDF', async () => {
  loadSessionResults.mockResolvedValue({ results: [] });
  findMany.mockResolvedValue([]);

  const pdf = await service.generate(7, 2025);

  expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
});

test('withFails=false builds a different PDF (no Fail Count column) for both layouts', async () => {
  const results = [result(1, 6, 1), result(2, 10, 1)];
  loadSessionResults.mockResolvedValue({ results });
  findMany.mockResolvedValue(
    results.map((r) => ({ id: r.enrollmentId, class: r.classLevel, next_year_roll: 1 })),
  );
  const strip = (b: Buffer) => b.toString('latin1').replace(/\/(CreationDate|ID)[^\n]*/g, '');
  const withFails = await service.generate(7, 2025);
  const noFails = await service.generate(7, 2025, undefined, false);

  expect(noFails.subarray(0, 4).toString()).toBe('%PDF');
  expect(strip(noFails)).not.toBe(strip(withFails));
});

test('classes filter keeps only those classes', async () => {
  const results = [result(1, 6, 1), result(2, 7, 1)];
  loadSessionResults.mockResolvedValue({ results });
  findMany.mockResolvedValue(
    results.map((r) => ({ id: r.enrollmentId, class: r.classLevel, next_year_roll: 1 })),
  );
  const all = (await service.generate(7, 2025)).toString('latin1');
  const only7 = (await service.generate(7, 2025, [7])).toString('latin1');
  const pages = (pdf: string) => pdf.match(/\/Type \/Page\b/g)?.length;
  expect(pages(all)).toBe(2); // one page per class
  expect(pages(only7)).toBe(1);
});

/** Text drawn with the built-in fonts, line by line, in drawing order. */
const texts = (pdf: Buffer) =>
  [...pdf.toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].flatMap((m) => {
    let body: string;
    try {
      body = zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      return [];
    }
    return [...body.matchAll(/\[(.*?)\] TJ/g)].map((t) =>
      [...t[1].matchAll(/<([0-9a-f]+)>/g)]
        .map((h) => Buffer.from(h[1], 'hex').toString('latin1'))
        .join('')
        .trim(),
    );
  });

const twoClasses = () => {
  const results = [result(1, 6, 1), result(2, 10, 1)];
  loadSessionResults.mockResolvedValue({ results });
  findMany.mockResolvedValue(
    results.map((r) => ({ id: r.enrollmentId, class: r.classLevel, next_year_roll: 1 })),
  );
};

test('chosen columns print in that order with their titles, per class', async () => {
  twoClasses();
  const lines = texts(
    await service.generate(7, 2025, undefined, true, [
      { key: 'name', title: 'Pupil' },
      { key: 'next_class', title: 'Goes' },
      { key: 'result', title: '' },
      { key: 'rank', title: 'Position' },
    ]),
  );
  const heads = lines.filter((t) => ['Pupil', 'Goes', 'Result', 'Position', 'GPA'].includes(t));
  // Class Six skips Result, the last class skips Next Class; a blank title prints the default.
  expect(heads).toEqual(['Pupil', 'Goes', 'Position', 'Pupil', 'Result', 'Position']);
});

test('only the first page of each class has a header', async () => {
  const results = [
    ...Array.from({ length: 80 }, (_, i) => result(i + 1, 6, i + 1)),
    result(81, 7, 1),
  ];
  loadSessionResults.mockResolvedValue({ results });
  findMany.mockResolvedValue(
    results.map((r) => ({ id: r.enrollmentId, class: r.classLevel, next_year_roll: 1 })),
  );
  const lines = texts(await service.generate(7, 2025));
  const count = (t: string) => lines.filter((l) => l === t).length;
  expect(lines).toContain('Page 2 of 3');
  expect(count('Test School')).toBe(2);
  expect(count('Student Name')).toBe(2);
  expect(lines.some((l) => l.includes('continued'))).toBe(false);
  expect(lines.filter((l) => /^Student \d/.test(l))).toHaveLength(81);
});

test('sort=roll: every section starts on its own page with a header', async () => {
  const results = [
    ...Array.from({ length: 50 }, (_, i) => result(i + 1, 6, i + 1)),
    { ...result(51, 6, 51), section: 'B', roll: 1 },
    result(52, 7, 1),
  ];
  loadSessionResults.mockResolvedValue({ results });
  findMany.mockResolvedValue(
    results.map((r) => ({ id: r.enrollmentId, class: r.classLevel, next_year_roll: 1 })),
  );
  const lines = texts(await service.generate(7, 2025, undefined, true, undefined, 'roll'));
  expect(lines.filter((l) => / - Section /.test(l))).toEqual([
    expect.stringMatching(/Six.* - Section A$/),
    expect.stringMatching(/Six.* - Section B$/),
    expect.stringMatching(/Seven.* - Section A$/),
  ]);
  expect(lines.filter((l) => l === 'Test School')).toHaveLength(3);
  expect(lines.filter((l) => l === 'Student Name')).toHaveLength(3);
  // Page numbers count within the section.
  expect(lines.filter((l) => /^Page /.test(l))).toEqual([
    'Page 1 of 2',
    'Page 2 of 2',
    'Page 1 of 1',
    'Page 1 of 1',
  ]);
});

test('sort=roll lists by section then roll; the default is by rank', async () => {
  const results = [
    { ...result(1, 6, 1), section: 'B', roll: 1 },
    { ...result(2, 6, 2), section: 'A', roll: 12 },
    { ...result(3, 6, 3), section: 'A', roll: 3 },
    { ...result(4, 6, 0), section: 'A', roll: 1, held: true },
  ];
  loadSessionResults.mockResolvedValue({ results });
  findMany.mockResolvedValue(
    results.map((r) => ({ id: r.enrollmentId, class: 6, next_year_roll: 1 })),
  );
  const names = async (sort?: 'rank' | 'roll') =>
    texts(await service.generate(7, 2025, undefined, true, undefined, sort)).filter((t) =>
      /^Student \d/.test(t),
    );
  expect(await names()).toEqual(['Student 1', 'Student 2', 'Student 3', 'Student 4']);
  // By roll the withheld student is listed in their place, not last.
  expect(await names('roll')).toEqual(['Student 4', 'Student 3', 'Student 2', 'Student 1']);
});

test('a failed student has Failed in the Rank column', async () => {
  const failed = { ...result(1, 6, 1), saved: { status: 'Failed', merit: 1, failCount: 3 } };
  loadSessionResults.mockResolvedValue({ results: [failed] });
  findMany.mockResolvedValue([{ id: 1, class: 6, next_year_roll: 1 }]);
  const lines = texts(await service.generate(7, 2025));
  expect(lines[lines.indexOf('Student 1') - 1]).toBe('Failed');
});

describe('withheld students', () => {
  const held = (id: number, classLevel: number, roll: number) => ({
    ...result(id, classLevel, 0),
    held: true,
    roll,
    studentName: `Held ${id}`,
    // Left over from before the hold: never printed.
    grandTotal: 987,
    gpa: 3.21,
    saved: { status: 'Withheld', merit: 0, failCount: 2 },
  });
  const load = (results: ReturnType<typeof result>[]) => {
    loadSessionResults.mockResolvedValue({ results });
    findMany.mockResolvedValue(
      results.map((r) => ({ id: r.enrollmentId, class: r.classLevel, next_year_roll: 0 })),
    );
  };

  test('come last in their class by roll, with Withheld as rank and no marks', async () => {
    load([held(1, 6, 9), held(2, 6, 4), result(3, 6, 1), result(4, 7, 1)]);
    const lines = texts(await service.generate(7, 2025));
    const at = (t: string) => lines.indexOf(t);
    expect(at('Student 3')).toBeLessThan(at('Held 2'));
    expect(at('Held 2')).toBeLessThan(at('Held 1'));
    expect(at('Held 1')).toBeLessThan(at('Student 4'));
    expect(lines[at('Held 2') - 1]).toBe('Withheld');
    expect(lines.slice(at('Held 2'), at('Held 2') + 7)).toEqual([
      'Held 2',
      'A-4',
      '-',
      '-',
      '-',
      '-',
      '-',
    ]);
    expect(lines).not.toContain('987');
    expect(lines).not.toContain('3.21');
  });

  test('stay marked without the Rank column', async () => {
    load([held(1, 6, 9), result(2, 6, 1), held(3, 10, 1), result(4, 10, 1)]);
    const lines = texts(
      await service.generate(7, 2025, undefined, true, [{ key: 'name' }, { key: 'result' }]),
    );
    expect(lines).toContain('Held 1 (Withheld)');
    expect(lines[lines.indexOf('Held 3') + 1]).toBe('Withheld');
  });

  test('a class of only withheld students prints; an ungenerated class does not', async () => {
    const pending = { ...result(3, 7, 0), saved: { status: 'Pending', merit: 0, failCount: 0 } };
    load([held(1, 6, 1), held(2, 7, 1), pending]);
    const lines = texts(await service.generate(7, 2025));
    expect(lines).toContain('Held 1');
    expect(lines).not.toContain('Held 2');
    expect(lines).not.toContain('Student 3');
  });
});

test('only columns of the other kind of class: the page still lists the names', async () => {
  twoClasses();
  const lines = texts(await service.generate(7, 2025, [10], true, [{ key: 'new_roll' }]));
  expect(lines).toContain('Student Name');
  expect(lines).toContain('Student 2');
});

test('Bangla titles embed the Bangla font; long titles still build', async () => {
  twoClasses();
  const pdf = await service.generate(7, 2025, undefined, true, [
    { key: 'name', title: 'শিক্ষার্থীর নাম' },
    { key: 'rank', title: 'মেধাক্রম' },
    { key: 'gpa', title: 'Supercalifragilisticexpialido' },
    { key: 'total', title: 'Counterrevolutionaries Number' },
  ]);
  expect(pdf.toString('latin1')).toMatch(/Solaiman/i);
});
