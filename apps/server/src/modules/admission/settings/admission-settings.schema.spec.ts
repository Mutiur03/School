import { admissionSettingsSchema } from '@school/shared-schemas';

const base = { admission_open: false, instruction: 'test' };

describe('admissionSettingsSchema admission_year', () => {
  it('rejects empty string (must not coerce to 0)', () => {
    const result = admissionSettingsSchema.safeParse({ ...base, admission_year: '' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toMatch(/required|4-digit/i);
  });

  it('rejects non-numeric and out-of-range values', () => {
    for (const admission_year of ['abcd', '-5', '0', '999', '3000']) {
      expect(admissionSettingsSchema.safeParse({ ...base, admission_year }).success).toBe(false);
    }
  });

  it('accepts a valid 4-digit year as number', () => {
    const result = admissionSettingsSchema.safeParse({ ...base, admission_year: '2026' });
    expect(result.success && result.data.admission_year).toBe(2026);
  });
});
