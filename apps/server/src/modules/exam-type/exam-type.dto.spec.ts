import { examTypeSchema, schoolExamTypesSchema } from '@school/shared-schemas';

describe('examTypeSchema', () => {
  it('rejects names longer than 100 characters', () => {
    expect(examTypeSchema.safeParse({ name: 'a'.repeat(101) }).success).toBe(false);
  });

  it('rejects negative sort_order', () => {
    const result = examTypeSchema.safeParse({ name: 'Midterm', sort_order: -1 });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toMatch(/0 or greater/i);
  });

  it('rejects sort_order above Postgres INT4 max', () => {
    const result = examTypeSchema.safeParse({ name: 'Midterm', sort_order: 5_675_675_675 });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toMatch(/too large/i);
  });

  it('accepts a valid name and fills the defaults', () => {
    expect(examTypeSchema.parse({ name: ' Midterm ', sort_order: 0 })).toEqual({
      name: 'Midterm',
      sort_order: 0,
      is_year_end: false,
      assign_to_new_schools: false,
    });
  });
});

describe('schoolExamTypesSchema', () => {
  it('needs an array of positive ids', () => {
    expect(schoolExamTypesSchema.safeParse({ exam_type_ids: [1, 2] }).success).toBe(true);
    expect(schoolExamTypesSchema.safeParse({ exam_type_ids: [0] }).success).toBe(false);
    expect(schoolExamTypesSchema.safeParse({}).success).toBe(false);
  });
});
