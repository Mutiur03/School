import {
  computeStudentResult,
  rankStudents,
  examsForClass,
  type MarkInput,
  type StudentInput,
  type SubjectInput,
} from './session-result.js';

const PREV = 1;
const YE = 2;
const ALL_CLASSES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const GROUPED = new Set([9, 10, 11, 12]);
const YEAR_END_ONLY = new Set([10, 12]);
const TABLE: Record<number, Record<number, number>> = {
  6: { 50: 30, 100: 64 },
  7: { 50: 30, 100: 64 },
  8: { 50: 30, 100: 64 },
  9: { 50: 30, 100: 64 },
  10: { 50: 15, 100: 30 },
};

const sub = (id: number, cls: number, o: Partial<SubjectInput> = {}): SubjectInput => ({
  id,
  name: `S${id}`,
  class: cls,
  group: null,
  priority: id,
  parent_id: null,
  subject_type: 'single',
  assessment_type: 'exam',
  marking_scheme: 'TOTAL',
  full_mark: 100,
  pass_mark: 33,
  cq_mark: 0,
  mcq_mark: 0,
  practical_mark: 0,
  cq_pass_mark: 0,
  mcq_pass_mark: 0,
  practical_pass_mark: 0,
  ...o,
});
const mark = (subject_id: number, exam_id: number, marks: number | null): MarkInput => ({
  subject_id,
  exam_id,
  marks,
  cq_marks: null,
  mcq_marks: null,
  practical_marks: null,
});
const run = (o: Partial<StudentInput>) =>
  computeStudentResult({
    enrollmentId: 1,
    classLevel: 6,
    group: null,
    section: 'A',
    roll: 1,
    fourthSubjectId: null,
    subjects: [],
    marks: [],
    previousExamId: PREV,
    yearEndExamId: YE,
    ...o,
  });
/** Spread a combined total over the exams the class actually uses. */
const marksFor = (cls: number, id: number, total: number) =>
  YEAR_END_ONLY.has(cls)
    ? [mark(id, YE, total)]
    : [mark(id, PREV, Math.floor(total / 2)), mark(id, YE, Math.ceil(total / 2))];

// ---- independent oracle (integer maths) ----
const band = (combined: number, full: number) =>
  combined * 100 >= 80 * full
    ? 5
    : combined * 100 >= 70 * full
      ? 4
      : combined * 100 >= 60 * full
        ? 3.5
        : combined * 100 >= 50 * full
          ? 3
          : combined * 100 >= 40 * full
            ? 2
            : 1;

function oracle(cls: number, combined: number[], fourth: boolean, allowed: number) {
  const M = YEAR_END_ONLY.has(cls) ? 1 : 2;
  const full = 100 * M;
  const pass = TABLE[cls]?.[100] ?? 33 * M;
  let sum = 0;
  let bonus = 0;
  let fails = 0;
  let n = 0;
  combined.forEach((c, i) => {
    const ok = c >= pass;
    const gp = ok ? band(c, full) : 0;
    if (fourth && i === combined.length - 1) {
      if (gp > 2) bonus = gp - 2;
    } else {
      sum += gp;
      n++;
      if (!ok) fails++;
    }
  });
  const norm = GROUPED.has(cls) && !fourth;
  const raw = fails > 0 || n < (norm ? 2 : 1) ? 0 : norm ? (sum - 2) / (n - 1) : (sum + bonus) / n;
  return {
    gpa: Math.round(Math.min(raw, 5) * 100) / 100,
    failCount: fails,
    isFailed: fails > Math.max(0, allowed),
    total: combined.reduce((a, b) => a + b, 0),
  };
}

// Percent-of-full profile -> combined marks for a class.
const PCTS = [0, 30, 32, 33, 40, 50, 64, 80]; // 30/32/64 straddle the class-specific pass lines
const combinedFor = (cls: number, pct: number) => (YEAR_END_ONLY.has(cls) ? pct : pct * 2);

describe('v1 results: every class x 8^4 mark profiles x 4th subject x allowed fails', () => {
  it.each(ALL_CLASSES)('class %i matches the oracle', (cls) => {
    const subjects = [1, 2, 3, 4].map((i) => sub(i, cls));
    let checked = 0;
    for (const a of PCTS)
      for (const b of PCTS)
        for (const c of PCTS)
          for (const d of PCTS) {
            const comb = [a, b, c, d].map((p) => combinedFor(cls, p));
            const marks = comb.flatMap((t, i) => marksFor(cls, i + 1, t));
            for (const fourth of [false, true]) {
              for (const allowed of [0, 1]) {
                const got = run({
                  classLevel: cls,
                  subjects,
                  marks,
                  fourthSubjectId: fourth ? 4 : null,
                  maxAllowedFails: allowed,
                });
                const want = oracle(cls, comb, fourth, allowed);
                if (
                  got.gpa !== want.gpa ||
                  got.failCount !== want.failCount ||
                  got.isFailed !== want.isFailed ||
                  got.totalMarks !== want.total
                ) {
                  throw new Error(
                    `class ${cls} ${comb} fourth=${fourth} allowed=${allowed}: got ${JSON.stringify({ gpa: got.gpa, f: got.failCount, x: got.isFailed, t: got.totalMarks })} want ${JSON.stringify(want)}`,
                  );
                }
                if (got.gpa < 0 || got.gpa > 5) throw new Error('gpa out of range');
                if (got.failCount > 0 && got.gpa !== 0) throw new Error('fail but gpa>0');
                checked++;
              }
            }
          }
    expect(checked).toBe(8 ** 4 * 4);
  });
});

describe('v1 results: exam mode per class', () => {
  it.each(ALL_CLASSES)('class %i', (cls) => {
    expect(examsForClass(cls)).toBe(YEAR_END_ONLY.has(cls) ? 'yearEndOnly' : 'both');
  });

  it.each(ALL_CLASSES)(
    'class %i: previous-exam marks are ignored only for year-end-only classes',
    (cls) => {
      const subjects = [sub(1, cls), sub(2, cls)];
      const marks = [1, 2].flatMap((id) => [mark(id, PREV, 0), mark(id, YE, 100)]);
      const r = run({ classLevel: cls, subjects, marks });
      expect(r.totalMarks).toBe(200); // PREV=0 adds nothing either way
      const withPrev = run({
        classLevel: cls,
        subjects,
        marks: [1, 2].flatMap((id) => [mark(id, PREV, 50), mark(id, YE, 100)]),
      });
      expect(withPrev.totalMarks).toBe(YEAR_END_ONLY.has(cls) ? 200 : 300);
      expect(withPrev.subjects[0]!.fullMark).toBe(YEAR_END_ONLY.has(cls) ? 100 : 200);
    },
  );
});

describe('v1 results: subject shapes across classes', () => {
  it.each(ALL_CLASSES)('class %i: main subject with two papers sums papers, one grade', (cls) => {
    const M = YEAR_END_ONLY.has(cls) ? 1 : 2;
    const subjects = [
      sub(1, cls, { subject_type: 'main', full_mark: 0 }),
      sub(2, cls, {
        subject_type: 'paper',
        parent_id: 1,
        full_mark: 50,
        pass_mark: 17,
        priority: 2,
      }),
      sub(3, cls, {
        subject_type: 'paper',
        parent_id: 1,
        full_mark: 50,
        pass_mark: 16,
        priority: 3,
      }),
      sub(4, cls),
    ];
    const marks = [
      ...marksFor(cls, 2, 40 * M),
      ...marksFor(cls, 3, 40 * M),
      ...marksFor(cls, 4, 90 * M),
    ];
    const r = run({ classLevel: cls, subjects, marks });
    expect(r.subjects).toHaveLength(2);
    const main = r.subjects[0]!;
    expect(main.fullMark).toBe(100 * M);
    expect(main.combined).toBe(80 * M);
    expect(main.grade).toBe('A+');
    expect(main.papers).toHaveLength(2);
  });

  it.each(ALL_CLASSES)('class %i: continuous subject never affects GPA or fail count', (cls) => {
    const M = YEAR_END_ONLY.has(cls) ? 1 : 2;
    const subjects = [sub(1, cls), sub(2, cls), sub(3, cls, { assessment_type: 'continuous' })];
    const base = [...marksFor(cls, 1, 90 * M), ...marksFor(cls, 2, 90 * M)];
    const lo = run({ classLevel: cls, subjects, marks: [...base, ...marksFor(cls, 3, 0)] });
    const hi = run({ classLevel: cls, subjects, marks: [...base, ...marksFor(cls, 3, 100 * M)] });
    expect(lo.gpa).toBe(hi.gpa);
    expect(lo.failCount).toBe(0);
    expect(hi.totalMarks).toBe(lo.totalMarks); // continuous excluded from totalMarks
    expect(hi.grandTotal).toBeGreaterThan(lo.grandTotal);
  });

  it.each(ALL_CLASSES)('class %i: missing marks count as 0 and fail', (cls) => {
    const r = run({
      classLevel: cls,
      subjects: [sub(1, cls), sub(2, cls)],
      marks: marksFor(cls, 1, 100),
    });
    expect(r.subjects.find((s) => s.subjectId === 2)).toMatchObject({
      combined: 0,
      passed: false,
      gp: 0,
    });
    expect(r.gpa).toBe(0);
    expect(r.isFailed).toBe(true);
  });

  it.each([9, 10, 11, 12])('class %i: other-group and other-class subjects are ignored', (cls) => {
    const subjects = [
      sub(1, cls),
      sub(2, cls, { group: 'Science' }),
      sub(3, cls, { group: 'Arts' }),
      sub(4, cls - 1),
      sub(5, cls),
    ];
    const marks = [1, 2, 3, 4, 5].flatMap((id) => marksFor(cls, id, 160));
    const r = run({ classLevel: cls, group: 'Science', subjects, marks });
    expect(r.subjects.map((s) => s.subjectId).sort()).toEqual([1, 2, 5]);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    'class %i (ungrouped): group on subjects does not filter',
    (cls) => {
      const subjects = [sub(1, cls, { group: 'Science' }), sub(2, cls, { group: 'Arts' })];
      const marks = [1, 2].flatMap((id) => marksFor(cls, id, 160));
      expect(run({ classLevel: cls, group: null, subjects, marks }).subjects).toHaveLength(2);
    },
  );
});

describe('v1 results: pass-line boundaries per class', () => {
  it.each(ALL_CLASSES)('class %i: exactly at pass line passes, one below fails', (cls) => {
    const M = YEAR_END_ONLY.has(cls) ? 1 : 2;
    const line = TABLE[cls]?.[100] ?? 33 * M;
    const subjects = [sub(1, cls)];
    expect(
      run({ classLevel: cls, subjects, marks: marksFor(cls, 1, line) }).subjects[0],
    ).toMatchObject({
      passed: true,
      passMark: line,
    });
    expect(
      run({ classLevel: cls, subjects, marks: marksFor(cls, 1, line - 1) }).subjects[0]!.passed,
    ).toBe(false);
  });

  it('a pass below 33% is graded D 1.0, never F', () => {
    // class 6: pass line 64/200 = 32%
    const r = run({ classLevel: 6, subjects: [sub(1, 6)], marks: marksFor(6, 1, 64) });
    expect(r.subjects[0]).toMatchObject({ passed: true, grade: 'D', gp: 1 });
  });
});

describe('v1 results: BREAKDOWN component rules (all classes)', () => {
  it.each(ALL_CLASSES)('class %i: total can pass while a component fails', (cls) => {
    const M = YEAR_END_ONLY.has(cls) ? 1 : 2;
    const subjects = [
      sub(1, cls, {
        marking_scheme: 'BREAKDOWN',
        pass_mark: 33,
        cq_mark: 70,
        mcq_mark: 30,
        cq_pass_mark: 23,
        mcq_pass_mark: 10,
      }),
    ];
    const at = (cq: number, mcq: number) =>
      [PREV, YE]
        .slice(YEAR_END_ONLY.has(cls) ? 1 : 0)
        .flatMap((e) => [{ ...mark(1, e, cq + mcq), cq_marks: cq, mcq_marks: mcq }]);
    const ok = run({ classLevel: cls, subjects, marks: at(30, 20) });
    expect(ok.subjects[0]!.passed).toBe(true);
    // CQ short by one on the combined sum
    const lowCq = run({ classLevel: cls, subjects, marks: at(Math.ceil((23 * M - 1) / M), 40) });
    if (M === 1) expect(lowCq.subjects[0]!.passed).toBe(false);
    const lowMcq = run({ classLevel: cls, subjects, marks: at(60, 4) });
    expect(lowMcq.subjects[0]!.passed).toBe(false);
  });
});

describe('v1 results: ranking', () => {
  const mk = (id: number, over: Record<string, number | boolean | string | null>) =>
    ({
      ...run({ enrollmentId: id }),
      enrollmentId: id,
      ...over,
    }) as ReturnType<typeof run>;

  it('passed before failed, then fewer fails, GPA, total, roll', () => {
    const rs = [
      mk(1, { isFailed: true, failCount: 2, gpa: 0, totalMarks: 500, roll: 1 }),
      mk(2, { isFailed: false, failCount: 0, gpa: 4, totalMarks: 600, roll: 5 }),
      mk(3, { isFailed: false, failCount: 0, gpa: 5, totalMarks: 500, roll: 9 }),
      mk(4, { isFailed: false, failCount: 0, gpa: 4, totalMarks: 600, roll: 2 }),
      mk(5, { isFailed: true, failCount: 1, gpa: 0, totalMarks: 100, roll: 3 }),
    ];
    const pos = rankStudents(rs);
    expect(pos.get(3)).toBe(1);
    expect(pos.get(4)).toBe(2); // ties on GPA+total -> lower roll first
    expect(pos.get(2)).toBe(3);
    expect(pos.get(5)).toBe(4); // failed: fewer fails first
    expect(pos.get(1)).toBe(5);
  });

  it('ranks each class separately and ignores groups', () => {
    const rs = [
      mk(1, { classLevel: 9, group: 'Science', gpa: 4, totalMarks: 400 }),
      mk(2, { classLevel: 9, group: 'Arts', gpa: 5, totalMarks: 400 }),
      mk(3, { classLevel: 11, group: 'Science', gpa: 3, totalMarks: 300 }),
    ];
    const pos = rankStudents(rs);
    expect(pos.get(2)).toBe(1);
    expect(pos.get(1)).toBe(2);
    expect(pos.get(3)).toBe(1);
  });
});
