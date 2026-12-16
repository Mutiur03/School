import { buildClassResults, gpaGrade } from './class-results.js';

const sub = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  priority: id,
  assessment_type: 'exam',
  full_mark: 100,
  pass_mark: 33,
  cq_mark: 0,
  mcq_mark: 0,
  practical_mark: 0,
  cq_pass_mark: 0,
  mcq_pass_mark: 0,
  practical_pass_mark: 0,
  marking_scheme: 'TOTAL',
  subject_type: 'single',
  parent_id: null,
  group: null,
  parent: null,
  ...extra,
});

const bangla = sub(1, 'Bangla');
const english = sub(2, 'English', {
  marking_scheme: 'BREAKDOWN',
  cq_mark: 70,
  mcq_mark: 30,
  cq_pass_mark: 23,
  mcq_pass_mark: 10,
});
const paper1 = sub(3, 'Math 1st Paper', {
  subject_type: 'paper',
  parent_id: 9,
  parent: { name: 'Math' },
  full_mark: 50,
});
const paper2 = sub(4, 'Math 2nd Paper', {
  subject_type: 'paper',
  parent_id: 9,
  parent: { name: 'Math' },
  full_mark: 50,
});
const subjects = [bangla, english, paper1, paper2] as any[];

const mark = (s: any, marks: number | null, extra: Record<string, unknown> = {}) => ({
  subject_id: s.id,
  exam_id: 5,
  marks,
  cq_marks: null,
  mcq_marks: null,
  practical_marks: null,
  subject: s,
  ...extra,
});

const enrollment = (roll: number, marks: any[], section = 'A') => ({
  id: 100 + roll,
  roll,
  section,
  group: null,
  fourth_subject_id: null,
  student: { id: roll, name: `Student ${roll}` },
  marks,
});

const all = (b: number, e: [number, number], m1: number, m2: number) => [
  mark(bangla, b),
  mark(english, e[0] + e[1], { cq_marks: e[0], mcq_marks: e[1] }),
  mark(paper1, m1),
  mark(paper2, m2),
];

const build = (enrollments: any[]) =>
  buildClassResults({ enrollments, subjects, applyBonus: false, cls: 6, examId: 5 });

it('grades every student and ranks the passed ones by GPA, then total', () => {
  const r = build([
    enrollment(1, all(85, [60, 25], 45, 44)),
    enrollment(2, all(90, [62, 26], 46, 45)),
    enrollment(3, all(20, [50, 20], 40, 40)),
  ]);
  expect(r.subjects.map((s) => s.name)).toEqual(['Bangla', 'English', 'Math']);
  const [s1, s2, s3] = r.students;
  expect(s1).toMatchObject({ state: 'passed', gpa: 5, grade: 'A+', position: 2, total: 259 });
  expect(s2).toMatchObject({ state: 'passed', position: 1, full: 300 });
  expect(s3).toMatchObject({ state: 'failed', gpa: 0, grade: 'F', position: null });
  expect(s3!.failed).toEqual(['Bangla']);
  const eng = s1!.subjects.find((l) => l.name === 'English')!;
  expect(eng.parts).toEqual([
    { label: 'CQ', mark: 60 },
    { label: 'MCQ', mark: 25 },
  ]);
  const math = s1!.subjects.find((l) => l.name === 'Math')!;
  expect(math).toMatchObject({ mark: 89, full: 100, lg: 'A+' });
  expect(math.parts).toEqual([
    { label: '1st Paper', mark: 45 },
    { label: '2nd Paper', mark: 44 },
  ]);
});

it('a missing mark (or paper) keeps the student unranked with no GPA', () => {
  const marks = all(85, [60, 25], 45, 44).slice(0, 3); // no Math 2nd Paper
  const r = build([enrollment(1, marks), enrollment(2, [])]);
  expect(r.students[0]).toMatchObject({
    state: 'missing',
    gpa: null,
    grade: null,
    position: null,
    missing: ['Math 2nd Paper'],
    total: 215,
  });
  expect(r.students[0]!.subjects.find((l) => l.name === 'Math')!.mark).toBeNull();
  expect(r.students[1]!.missing).toEqual(['Bangla', 'English', 'Math 1st Paper', 'Math 2nd Paper']);
});

it('ranks each section on its own and shares a place on a tie', () => {
  const r = build([
    enrollment(1, all(85, [60, 25], 45, 44)),
    enrollment(2, all(85, [60, 25], 45, 44)),
    enrollment(3, all(70, [50, 20], 40, 40)),
    enrollment(4, all(60, [50, 20], 40, 40), 'B'),
  ]);
  expect(r.students.map((s) => s.position)).toEqual([1, 1, 3, 1]);
});

it('GPA to letter grade', () => {
  expect([5, 4.2, 3.5, 3, 2.1, 1, 0.5].map(gpaGrade)).toEqual([
    'A+',
    'A',
    'A-',
    'B',
    'C',
    'D',
    'F',
  ]);
});
