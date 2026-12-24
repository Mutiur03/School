import { ACTIVITY_CHANGES_MAX } from '@school/shared-schemas';
import type { PrismaClient } from '@/generated/prisma/client.js';
import type { ActivityContext } from './activity.decorator.js';
import { attendanceChanges, difference, limited, marksChanges, values } from './values.js';

describe('difference', () => {
  it('keeps only what differs, with a gone or a new value as null', () => {
    expect(
      difference(
        [
          { label: 'Waiver', value: '25%' },
          { label: 'Year', value: '2026' },
          { label: 'Tuition', value: '৳500' },
        ],
        [
          { label: 'Waiver', value: '50%' },
          { label: 'Year', value: '2026' },
          { label: 'Exam fee', value: '৳200' },
        ],
      ),
    ).toEqual({
      changed: [
        { label: 'Waiver', before: '25%', after: '50%' },
        { label: 'Tuition', before: '৳500', after: null },
        { label: 'Exam fee', before: null, after: '৳200' },
      ],
    });
  });

  it('something new has first values, no change has none', () => {
    const now = [{ label: 'Waiver', value: '25%' }];
    expect(difference([], now)).toEqual({
      first: [{ label: 'Waiver', before: null, after: '25%' }],
    });
    expect(difference(now, now)).toBeUndefined();
  });

  it('two students of the same name stay apart', () => {
    const row = (id: number, value: string) => ({
      id,
      who: 'Rahim',
      roll: id,
      label: 'Six A',
      value,
    });
    expect(
      difference([row(1, 'Passed'), row(2, 'Failed')], [row(1, 'Withheld'), row(2, 'Failed')]),
    ).toEqual({
      changed: [{ who: 'Rahim', roll: 1, label: 'Six A', before: 'Passed', after: 'Withheld' }],
    });
  });
});

it('an entry keeps the first rows and says how many were left out', () => {
  const row = { label: 'x', before: '1', after: '2' };
  const out = limited({
    changed: Array(ACTIVITY_CHANGES_MAX - 1).fill(row),
    first: Array(5).fill(row),
  });
  expect(out.changed).toHaveLength(ACTIVITY_CHANGES_MAX - 1);
  expect(out.first).toHaveLength(1);
  expect(out.more).toBe(4);
});

describe('marksChanges', () => {
  const marks = (cq: number | null, mcq: number | null, total: number | null) => ({
    cq_marks: cq,
    mcq_marks: mcq,
    practical_marks: null,
    marks: total,
  });

  it('old and new per part, first entries apart, by roll', () => {
    expect(
      marksChanges([
        { who: 'Imran', roll: 17, before: marks(40, 18, 58), after: marks(40, 21, 61) },
        { who: 'Ayesha', roll: 4, before: marks(41, 20, 61), after: marks(47, 20, 67) },
        { who: 'Nafis', roll: 9, after: marks(30, 11, 41) },
      ]),
    ).toEqual({
      changed: [
        { who: 'Ayesha', roll: 4, label: 'CQ', before: '41', after: '47' },
        { who: 'Imran', roll: 17, label: 'MCQ', before: '18', after: '21' },
      ],
      first: [{ who: 'Nafis', roll: 9, label: 'CQ 30, MCQ 11', before: null, after: '41' }],
    });
  });

  it('one mark without parts, a mark taken away, and the subject when several', () => {
    expect(
      marksChanges([
        {
          who: 'Tania',
          roll: 1,
          subject: 'English',
          before: marks(null, null, 60),
          after: marks(null, null, null),
        },
      ]),
    ).toEqual({
      changed: [{ who: 'Tania', roll: 1, label: 'English, Marks', before: '60', after: null }],
    });
  });
});

it('attendanceChanges: totals, changes, and who was not present the first time', () => {
  expect(
    attendanceChanges([
      { who: 'Tanvir', roll: 7, after: 'absent' },
      { who: 'Mahin', roll: 19, after: 'present' },
      { who: 'Sumaiya', roll: 33, before: 'present', after: 'run-awayed' },
      { who: 'Jannat', roll: 34, before: 'present ', after: 'present' },
    ]),
  ).toEqual({
    changed: [
      { who: 'Sumaiya', roll: 33, label: 'Attendance', before: 'Present', after: 'Ran away' },
    ],
    first: [{ who: 'Tanvir', roll: 7, label: 'Absent', before: null, after: 'Absent' }],
    counts: [
      { label: 'Present', value: 2 },
      { label: 'Absent', value: 1 },
      { label: 'Ran away', value: 1 },
    ],
  });
});

it('values read nothing without a school or a usable id', async () => {
  const ctx = (over: Partial<ActivityContext>): ActivityContext => ({
    db: {} as PrismaClient,
    schoolId: 7,
    params: {},
    body: {},
    ...over,
  });
  expect(await values.feeWaiver(ctx({}))).toEqual([]);
  expect(await values.holiday(ctx({ params: { id: '3' }, schoolId: null }))).toEqual([]);
  expect(await values.schoolExamTypes(ctx({ params: { id: 'x' } }))).toEqual([]);
  expect(await values.voucher(ctx({ params: { id: '3' }, schoolId: null }))).toEqual([]);
  expect(await values.feeStructure(ctx({ body: { year: 'x', class: 6 } }))).toEqual([]);
  expect(await values.results(ctx({ body: { enrollment_ids: 'x' } }))).toEqual([]);
});
