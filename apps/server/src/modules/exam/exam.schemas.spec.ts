import {
  addExamsSchema,
  examRoutineSchema,
  examVisibilitySchema,
  updateExamSchema,
} from '@school/shared-schemas';

const exam = {
  exam_type_id: 2,
  exam_year: 2026,
  levels: [6],
  start_date: '2026-06-01',
  end_date: '2026-06-10',
  result_date: '2026-06-30',
};

describe('exam schemas', () => {
  it('addExamsSchema needs at least one full exam', () => {
    expect(addExamsSchema.safeParse({ exams: [] }).success).toBe(false);
    expect(addExamsSchema.safeParse({ exams: [{ exam_year: 2026 }] }).success).toBe(false);
    expect(addExamsSchema.safeParse({ exams: [exam] }).success).toBe(true);
  });

  it('updateExamSchema accepts a partial body but still validates fields', () => {
    expect(updateExamSchema.safeParse({}).success).toBe(true);
    expect(updateExamSchema.safeParse({ start_date: '2026-07-01' }).success).toBe(true);
    expect(updateExamSchema.safeParse({ levels: [] }).success).toBe(false);
    expect(updateExamSchema.safeParse({ exam_year: 1999 }).success).toBe(false);
  });

  it('examVisibilitySchema needs a boolean and rejects extras', () => {
    expect(examVisibilitySchema.safeParse({ visible: true }).success).toBe(true);
    expect(examVisibilitySchema.safeParse({ visible: 'yes' }).success).toBe(false);
    expect(examVisibilitySchema.safeParse({ visible: true, x: 1 }).success).toBe(false);
  });

  it('examRoutineSchema needs a key', () => {
    expect(examRoutineSchema.safeParse({ key: '7/exam_routines/a.pdf' }).success).toBe(true);
    expect(examRoutineSchema.safeParse({ key: ' ' }).success).toBe(false);
    expect(examRoutineSchema.safeParse({}).success).toBe(false);
  });
});
