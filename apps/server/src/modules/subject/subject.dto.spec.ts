import {
  addSubjectsSchema,
  cloneSubjectsSchema,
  updateSubjectSchema,
} from '@school/shared-schemas';

const subject = (over = {}) => ({
  name: 'Bangla',
  class: 6,
  full_mark: 100,
  pass_mark: 33,
  year: 2026,
  subject_type: 'single',
  assessment_type: 'exam',
  ...over,
});

describe('addSubjectsSchema', () => {
  it('needs at least one subject', () => {
    expect(addSubjectsSchema.safeParse({ subjects: [] }).success).toBe(false);
    expect(addSubjectsSchema.safeParse({}).success).toBe(false);
  });

  it('accepts a valid subject and fills defaults', () => {
    const r = addSubjectsSchema.parse({ subjects: [subject()] });
    expect(r.subjects[0]).toMatchObject({ marking_scheme: 'TOTAL', priority: 0, cq_mark: 0 });
  });

  it('rejects a paper without a parent and a pass mark above the full mark', () => {
    expect(
      addSubjectsSchema.safeParse({ subjects: [subject({ subject_type: 'paper' })] }).success,
    ).toBe(false);
    expect(addSubjectsSchema.safeParse({ subjects: [subject({ pass_mark: 101 })] }).success).toBe(
      false,
    );
  });
});

describe('updateSubjectSchema', () => {
  it('takes the form plus an optional old_parent_id', () => {
    const r = updateSubjectSchema.parse({ ...subject(), old_parent_id: '4' });
    expect(r.old_parent_id).toBe(4);
    expect(updateSubjectSchema.safeParse(subject()).success).toBe(true);
  });
});

describe('cloneSubjectsSchema', () => {
  it('coerces both years to integers and rejects junk', () => {
    expect(cloneSubjectsSchema.parse({ fromYear: '2025', toYear: 2026 })).toEqual({
      fromYear: 2025,
      toYear: 2026,
    });
    expect(cloneSubjectsSchema.safeParse({ fromYear: 2025 }).success).toBe(false);
    expect(cloneSubjectsSchema.safeParse({ fromYear: 'x', toYear: 2026 }).success).toBe(false);
    expect(cloneSubjectsSchema.safeParse({ fromYear: 1, toYear: 2026 }).success).toBe(false);
  });
});
