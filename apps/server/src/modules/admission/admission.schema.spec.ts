import {
  admissionFormSchema,
  admissionFormStatusSchema,
  admissionResultCreateSchema,
  admissionResultMultipartCompleteSchema,
  admissionResultUploadRequestSchema,
} from '@school/shared-schemas';

describe('admissionFormSchema', () => {
  it('strips fields an applicant must not set (status, school_id, id)', () => {
    const r = admissionFormSchema.parse({
      student_name_en: 'A',
      status: 'approved',
      school_id: 9,
      id: 'x',
      guardian_is_not_father: true,
    });
    expect(r).toEqual({ student_name_en: 'A' });
  });

  it('accepts nulls (edit sends stored rows) and coerces the year', () => {
    const r = admissionFormSchema.parse({ email: null, admission_year: '2026' });
    expect(r).toEqual({ email: null, admission_year: 2026 });
  });

  it('enforces column lengths', () => {
    expect(admissionFormSchema.safeParse({ birth_reg_no: '1'.repeat(18) }).success).toBe(false);
    expect(admissionFormSchema.safeParse({ father_phone: '0'.repeat(12) }).success).toBe(false);
  });

  it('refuses markup in text fields and letters in number fields, accepts empty ones', () => {
    const bad = {
      student_name_en: '<img src=x>',
      student_name_bn: 'Rahim',
      present_village_road: '<script>x</script>',
      prev_school_name: 'A > B',
      religion: '<b>',
      father_nid: '12345',
      mother_phone: '0171111111a',
      present_post_code: '59',
      birth_reg_no: '123',
    };
    for (const [field, value] of Object.entries(bad)) {
      expect([field, admissionFormSchema.safeParse({ [field]: value }).success]).toEqual([
        field,
        false,
      ]);
      expect(admissionFormSchema.safeParse({ [field]: '' }).success).toBe(true);
    }
    expect(
      admissionFormSchema.safeParse({
        student_name_bn: 'রহিম উদ্দিন',
        student_name_en: "Rahim O'Neil (Jr.)",
        father_phone: '01711111111',
        present_village_road: 'House 5, Road #3 & Lane 2',
      }).success,
    ).toBe(true);
  });

  it('rejects an empty admission year instead of coercing it to 0', () => {
    expect(admissionFormSchema.safeParse({ admission_year: '' }).success).toBe(false);
  });
});

describe('admissionFormStatusSchema', () => {
  it('only allows pending or approved', () => {
    expect(admissionFormStatusSchema.safeParse({ status: 'approved' }).success).toBe(true);
    expect(admissionFormStatusSchema.safeParse({ status: 'rejected' }).success).toBe(false);
    expect(admissionFormStatusSchema.safeParse({}).success).toBe(false);
  });
});

describe('admission result schemas', () => {
  it('create needs class and year; list keys are optional', () => {
    expect(admissionResultCreateSchema.safeParse({}).success).toBe(false);
    const r = admissionResultCreateSchema.parse({ class_name: ' 6 ', admission_year: '2026' });
    expect(r).toMatchObject({ class_name: '6', admission_year: 2026 });
  });

  it('upload request needs at least one file with a known list type', () => {
    const file = { filename: 'a.pdf', contentType: 'application/pdf', fileSize: 10 };
    const body = { className: '6', admissionYear: 2026 };
    expect(admissionResultUploadRequestSchema.safeParse({ ...body, files: [] }).success).toBe(
      false,
    );
    expect(
      admissionResultUploadRequestSchema.safeParse({
        ...body,
        files: [{ ...file, type: 'other' }],
      }).success,
    ).toBe(false);
    expect(
      admissionResultUploadRequestSchema.safeParse({
        ...body,
        files: [{ ...file, type: 'merit_list' }],
      }).success,
    ).toBe(true);
  });

  it('multipart completion needs parts', () => {
    expect(
      admissionResultMultipartCompleteSchema.safeParse({ key: 'k', uploadId: 'u', parts: [] })
        .success,
    ).toBe(false);
  });
});
