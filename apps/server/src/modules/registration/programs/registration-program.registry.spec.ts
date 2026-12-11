import { NotFoundException } from '@nestjs/common';
import { class6Program } from './class-6.program.js';
import { class9Program } from './class-9.program.js';
import { formatDateLong } from './pdf-rows.js';
import { coerceYear, pickYear, registrationFilterWhere } from './registration-program.js';
import {
  ALL_REGISTRATION_PROGRAMS,
  ProgramPipe,
  RegistrationProgramRegistry,
} from './registration-program.registry.js';

const registry = new RegistrationProgramRegistry(ALL_REGISTRATION_PROGRAMS);
const h = { wrapBnEn: (t: string) => t, joinAddr: (...p: any[]) => p.filter(Boolean).join(',') };
const person = {
  student_name_en: 'Rahim',
  father_name_en: 'Karim',
  mother_name_en: 'Rahima',
  birth_date: '14/05/2013',
  group_class_nine: 'Science',
};

describe('RegistrationProgramRegistry', () => {
  it('knows the four programs by their URL key', () => {
    expect(registry.keys().sort()).toEqual(['class-6', 'class-8', 'class-9', 'junior-scholarship']);
    expect(registry.get('class-9')).toBe(class9Program);
  });

  it('unknown program → 404, also through the route pipe', () => {
    expect(() => registry.get('class-7')).toThrow(NotFoundException);
    expect(new ProgramPipe(registry).transform('class-6')).toBe(class6Program);
    expect(() => new ProgramPipe(registry).transform('nope')).toThrow(NotFoundException);
  });

  it('a new program only needs to be listed (open for extension)', () => {
    const extra = { ...class6Program, key: 'class-7' as any };
    expect(
      new RegistrationProgramRegistry([...ALL_REGISTRATION_PROGRAMS, extra]).get('class-7'),
    ).toBe(extra);
  });
});

describe.each(ALL_REGISTRATION_PROGRAMS.map((p) => [p.key, p] as const))('program %s', (_k, p) => {
  it('has the schemas, file names and year plumbing the generic services rely on', () => {
    expect(p.schemas.form).toBeDefined();
    expect(p.schemas.settings).toBeDefined();
    expect(p.schemas.status.safeParse({ status: 'approved' }).success).toBe(true);
    expect(p.schemas.status.safeParse({ status: 'x' }).success).toBe(false);
    expect(p.files.excel).toMatch(/\.xlsx$/);
    expect(p.queryYearKeys).toContain(p.bodyYearKeys[0]);
    expect(p.settings.queryYearKeys).toContain('year');
    expect(p.pdf.title(2026)).toContain('2026');
  });

  it('mapIncoming drops UI-only and alias year keys but keeps the year column', () => {
    const out = p.mapIncoming({
      [p.yearField]: 2026,
      ssc_year: 2026,
      class9_year: 2026,
      same_as_permanent: true,
      guardian_is_not_father: true,
      photo: 'k',
      roll: '1',
    });
    expect(out).toMatchObject({ [p.yearField]: 2026, roll: '1' });
    // UI-only keys always go; alias year keys go only for programs that accept several (class 9).
    const aliases = p.bodyYearKeys.filter((k) => k !== p.yearField);
    for (const k of ['same_as_permanent', 'guardian_is_not_father', ...aliases]) {
      expect(out).not.toHaveProperty(k);
    }
  });

  it('builds PDF detail rows as [label, value] pairs', () => {
    const rows = p.pdf.detailRows(person, h);
    expect(rows.length).toBeGreaterThan(15);
    for (const [label, value] of rows) {
      expect(typeof label).toBe('string');
      expect(typeof value).toBe('string');
    }
  });
});

describe('behaviour differences kept per program', () => {
  it('only class 6 paginates on request; the others always', () => {
    expect(registry.keys().map((k) => [k, registry.get(k).alwaysPaginate])).toEqual([
      ['class-6', false],
      ['class-8', true],
      ['class-9', true],
      ['junior-scholarship', true],
    ]);
  });

  it('class 9: string ssc_batch on students, int ssc_year on settings, photo_path column', () => {
    expect(class9Program).toMatchObject({
      yearField: 'ssc_batch',
      settingsYearField: 'ssc_year',
      yearKind: 'string',
      photoField: 'photo_path',
    });
    expect(coerceYear(class9Program, 2027)).toBe('2027');
    expect(coerceYear(class6Program, '2027')).toBe(2027);
    expect(class9Program.mapOutgoing!({ photo_path: 'k' })).toEqual({
      photo_path: 'k',
      photo: 'k',
    });
    expect(class9Program.mapIncoming({ ssc_year: 1, photo: 'k' })).toEqual({ photo_path: 'k' });
    expect(class9Program.settings.enrollmentYearFromStored(2027)).toBe(2025);
    expect(class6Program.settings.enrollmentYearFromStored(2026)).toBe(2026);
    expect(
      class9Program.buildImportExtra!({ group_class_nine: 'Science', upobritti: 'Yes' }),
    ).toEqual({
      group: 'Science',
      has_stipend: 'Yes',
    });
  });

  it('class 6 photo keys use section-roll and the current year fallback', () => {
    expect(class6Program).toMatchObject({
      photoKeyStyle: 'section-roll',
      photoYearFallback: 'current',
    });
    expect(class9Program).toMatchObject({
      photoKeyStyle: 'timestamp',
      photoYearFallback: 'unknown',
    });
  });

  it('class 6 / 8 PDFs differ in the previous-school block', () => {
    const labels = (k: string) =>
      registry
        .get(k)
        .pdf.detailRows(person, h)
        .map(([l]) => l);
    expect(labels('class-6')).toContain('Previous School Information:');
    expect(labels('class-8')).toContain('Information of Class Six:');
    expect(labels('junior-scholarship')).toContain('Information of Class Six:');
    expect(labels('class-9')).toContain('Main and 4th Subject:');
  });
});

describe('helpers', () => {
  it('pickYear takes the first non-empty key', () => {
    expect(pickYear({ a: '', b: 2, c: 3 }, ['a', 'b', 'c'])).toBe(2);
    expect(pickYear({}, ['a'])).toBeUndefined();
  });

  it('registrationFilterWhere scopes by school and applies year/section/status', () => {
    expect(
      registrationFilterWhere(7, class9Program, { ssc_year: '2027', section: 'A', status: 'all' }),
    ).toEqual({ school_id: 7, ssc_batch: '2027', section: 'A' });
  });

  it('formatDateLong formats d/m/yyyy and ISO dates', () => {
    expect(formatDateLong('14/05/2013')).toBe('14 May, 2013');
    expect(formatDateLong('2013-05-14')).toBe('14 May, 2013');
    expect(formatDateLong('soon')).toBe('soon');
  });
});
