import { calculateGPA, getGradeByPercentage, isGroupedClass } from './grading.js';

/** Every class the system can have: Play(-2) .. 12. */
const ALL_CLASSES = [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const GROUPED = new Set([9, 10, 11, 12]);

// Independent oracle: exact integer arithmetic, no floats.
const BANDS: [number, string, number][] = [
  [80, 'A+', 5],
  [70, 'A', 4],
  [60, 'A-', 3.5],
  [50, 'B', 3],
  [40, 'C', 2],
  [33, 'D', 1],
];
const bandOf = (obtained: number, full: number) => {
  const hit = BANDS.find(([min]) => obtained * 100 >= min * full);
  return hit ? { lg: hit[1], gp: hit[2] } : { lg: 'F', gp: 0 };
};

const row = (id: number, marks: number, o: Record<string, unknown> = {}) => ({
  subject_id: id,
  assessment_type: 'exam',
  marks,
  full_mark: 100,
  pass_mark: 33,
  marking_scheme: 'TOTAL',
  ...o,
});

describe('getGradeByPercentage: bands', () => {
  it('every whole percent 0..100 maps to the documented band', () => {
    for (let p = 0; p <= 100; p++) {
      expect(getGradeByPercentage(p)).toEqual(bandOf(p, 100));
    }
  });

  it('boundaries are inclusive and decimals fall into the lower band', () => {
    const cases: [number, string][] = [
      [32.99, 'F'],
      [33, 'D'],
      [39.99, 'D'],
      [40, 'C'],
      [49.99, 'C'],
      [50, 'B'],
      [59.99, 'B'],
      [60, 'A-'],
      [69.99, 'A-'],
      [70, 'A'],
      [79.99, 'A'],
      [80, 'A+'],
      [100, 'A+'],
    ];
    for (const [p, lg] of cases) expect(getGradeByPercentage(p).lg).toBe(lg);
  });

  it('whole marks never land on the wrong side of a band for any full mark 1..300', () => {
    // percentage = obtained / full * 100 (what calculateGPA passes in)
    for (let full = 1; full <= 300; full++) {
      for (let m = 0; m <= full; m++) {
        expect(getGradeByPercentage((m / full) * 100)).toEqual(bandOf(m, full));
      }
    }
  });
});

describe('getGradeByPercentage: pass marks and components', () => {
  it('an absolute pass mark above 33% fails even a "D" percentage', () => {
    // full 200, pass 70: 68 marks = 34% would pass by percentage but is below the pass mark
    expect(getGradeByPercentage(34, { total: 68, total_pass: 70 })).toEqual({ lg: 'F', gp: 0 });
    expect(getGradeByPercentage(35, { total: 70, total_pass: 70 })).toEqual({ lg: 'D', gp: 1 });
  });

  it('percentage below 33 fails even with no pass mark set', () => {
    expect(getGradeByPercentage(32.9, { total: 32.9 }).lg).toBe('F');
  });

  it.each(ALL_CLASSES)(
    'class %i: BREAKDOWN component rules apply only to grouped classes',
    (cls) => {
      const failsCq = {
        total: 60,
        total_pass: 33,
        cq: 10,
        cq_pass: 23,
        mcq: 30,
        mcq_pass: 10,
        className: cls,
        marking_scheme: 'BREAKDOWN',
      };
      const out = getGradeByPercentage(60, failsCq);
      expect(out.lg).toBe(GROUPED.has(cls) ? 'F' : 'A-');
      // optional (4th) subject is exempt from component rules
      expect(getGradeByPercentage(60, { ...failsCq, isOptional: true }).lg).toBe('A-');
      // TOTAL scheme ignores components (their marks are null)
      expect(getGradeByPercentage(60, { ...failsCq, marking_scheme: 'TOTAL' }).lg).toBe('A-');
    },
  );

  it('each BREAKDOWN component can fail on its own (cq, mcq, practical)', () => {
    const base = {
      total: 80,
      total_pass: 33,
      cq: 50,
      cq_pass: 23,
      mcq: 20,
      mcq_pass: 10,
      pr: 10,
      pr_pass: 5,
      className: 9,
      marking_scheme: 'BREAKDOWN',
    };
    expect(getGradeByPercentage(80, base).lg).toBe('A+');
    expect(getGradeByPercentage(80, { ...base, cq: 22 }).lg).toBe('F');
    expect(getGradeByPercentage(80, { ...base, mcq: 9 }).lg).toBe('F');
    expect(getGradeByPercentage(80, { ...base, pr: 4 }).lg).toBe('F');
    expect(getGradeByPercentage(80, { ...base, cq: 23, mcq: 10, pr: 5 }).lg).toBe('A+');
  });
});

describe('isGroupedClass', () => {
  it.each(ALL_CLASSES)('class %i', (cls) => expect(isGroupedClass(cls)).toBe(GROUPED.has(cls)));
});

// ---- calculateGPA grid -------------------------------------------------------------------
const PROFILE = [0, 32, 33, 40, 50, 60, 70, 80, 100];
const N = 4; // exam subjects; id 4 can be the 4th (optional) subject

type Scenario = { marks: number[]; fourth: number | null; bonus: boolean; allowed: number };

function oracle(cls: number, s: Scenario) {
  let total = 0;
  let gp = 0;
  let fails = 0;
  let count = 0;
  s.marks.forEach((m, i) => {
    total += m;
    const g = bandOf(m, 100);
    const optional = s.fourth === i + 1;
    if (optional && s.bonus) {
      if (g.gp > 2) gp += g.gp - 2;
    } else {
      gp += g.gp;
      if (g.lg === 'F') fails++;
      count++;
    }
  });
  let gpa = 0;
  if (fails === 0) {
    if (s.fourth === null && GROUPED.has(cls)) gpa = count > 1 ? (gp - 2) / (count - 1) : 0;
    else gpa = count > 0 ? gp / count : 0;
  }
  return {
    gpa: Math.min(gpa, 5),
    totalMarks: total,
    failedSubjectCount: fails,
    isFailed: fails > Math.max(0, s.allowed) && count > 0,
  };
}

function* scenarios(): Generator<Scenario> {
  const idx = Array.from({ length: N }, () => 0);
  for (;;) {
    const marks = idx.map((i) => PROFILE[i]!);
    for (const fourth of [null, 4])
      for (const bonus of [true, false])
        for (const allowed of [0, 1, 2]) yield { marks, fourth, bonus, allowed };
    let k = N - 1;
    while (k >= 0 && ++idx[k]! === PROFILE.length) idx[k--] = 0;
    if (k < 0) return;
  }
}

describe('calculateGPA grid: every class x 9^4 mark profiles x 4th subject x bonus x allowed fails', () => {
  it.each(ALL_CLASSES)('class %i matches the oracle', (cls) => {
    let checked = 0;
    for (const s of scenarios()) {
      const got = calculateGPA(
        s.marks.map((m, i) => row(i + 1, m)),
        s.fourth,
        s.bonus,
        cls,
        s.allowed,
      );
      const want = oracle(cls, s);
      if (
        got.gpa !== want.gpa ||
        got.totalMarks !== want.totalMarks ||
        got.failedSubjectCount !== want.failedSubjectCount ||
        got.isFailed !== want.isFailed
      ) {
        throw new Error(
          `class ${cls} ${JSON.stringify(s)}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`,
        );
      }
      checked++;
    }
    expect(checked).toBe(9 ** N * 12);
  });

  it('GPA is always within 0..5, and any F means GPA 0', () => {
    for (const cls of ALL_CLASSES) {
      for (const s of scenarios()) {
        const out = calculateGPA(
          s.marks.map((m, i) => row(i + 1, m)),
          s.fourth,
          s.bonus,
          cls,
          s.allowed,
        );
        if (!(out.gpa >= 0 && out.gpa <= 5)) throw new Error(`range ${cls} ${JSON.stringify(s)}`);
        if (out.failedSubjectCount > 0 && out.gpa !== 0)
          throw new Error(`F but gpa>0 ${cls} ${JSON.stringify(s)}`);
      }
    }
  });

  it('raising one mark never lowers the GPA (monotonic)', () => {
    for (const cls of [6, 9, 12]) {
      for (const s of scenarios()) {
        if (s.allowed !== 0) continue;
        const base = calculateGPA(
          s.marks.map((m, i) => row(i + 1, m)),
          s.fourth,
          s.bonus,
          cls,
          0,
        ).gpa;
        for (let i = 0; i < N; i++) {
          const up = s.marks.map((m, j) => (j === i ? Math.min(100, m + 10) : m));
          const next = calculateGPA(
            up.map((m, j) => row(j + 1, m)),
            s.fourth,
            s.bonus,
            cls,
            0,
          ).gpa;
          if (next < base)
            throw new Error(`not monotonic class ${cls} ${JSON.stringify(s)} subject ${i + 1}`);
        }
      }
    }
  });
});

describe('calculateGPA: other shapes', () => {
  it('non-exam (continuous) rows and unusable rows are ignored', () => {
    const out = calculateGPA(
      [
        row(1, 80),
        row(2, 80, { assessment_type: 'continuous' }),
        row(3, 80, { full_mark: -5 }), // 0 falls back to 100, negative is unusable
        row(4, Number.NaN as unknown as number),
      ],
      null,
      false,
      6,
    );
    expect(out).toMatchObject({ gpa: 5, totalMarks: 80, failedSubjectCount: 0 });
  });

  it('full marks other than 100 grade by percentage and by absolute pass mark', () => {
    // 60/150 = 40% -> C, but pass mark 70 -> F
    const f = calculateGPA([row(1, 60, { full_mark: 150, pass_mark: 70 })], null, false, 6);
    expect(f.failedSubjectCount).toBe(1);
    const ok = calculateGPA([row(1, 60, { full_mark: 150, pass_mark: 50 })], null, false, 6);
    expect(ok.gpa).toBe(2);
  });

  it('a grouped class with a single compulsory subject has GPA 0 (needs 2 for the normalisation)', () => {
    expect(calculateGPA([row(1, 100)], null, false, 9).gpa).toBe(0);
    expect(calculateGPA([row(1, 100)], null, false, 6).gpa).toBe(5);
  });

  it('no subjects at all: GPA 0 and not failed', () => {
    expect(calculateGPA([], null, false, 6)).toEqual({
      gpa: 0,
      totalMarks: 0,
      failedSubjectCount: 0,
      isFailed: false,
    });
  });

  it('half and tenth marks grade correctly at the 33/40/80 boundaries', () => {
    for (const [m, lg] of [
      [32.5, 'F'],
      [33, 'D'],
      [39.5, 'D'],
      [40, 'C'],
      [79.5, 'A'],
      [80, 'A+'],
    ] as const) {
      expect(getGradeByPercentage(m, { total: m, total_pass: 33 }).lg).toBe(lg);
    }
  });
});
