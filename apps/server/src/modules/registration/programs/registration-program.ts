import type { ZodTypeAny } from 'zod';

export type RegistrationProgramKey = 'class-6' | 'class-8' | 'class-9' | 'junior-scholarship';

export type PdfRowHelpers = {
  wrapBnEn: (text: string) => string;
  joinAddr: (v: any, po: any, pc: any, upz: any, dist: any) => string;
};

/**
 * Everything that differs between registration programs (Strategy). The generic services in
 * `../registration*.service.ts` read these values and never branch on `key`; adding a program
 * means adding one object here and listing it in `REGISTRATION_PROGRAMS`.
 */
export interface RegistrationProgram {
  /** URL segment: `/registrations/:program`, `/registration-settings/:program`. */
  key: RegistrationProgramKey;
  /** Human label used in error messages ("Class 6 settings year ..."). */
  label: string;
  /** Prisma delegates (student rows / per-year settings rows). */
  studentModel:
    | 'student_registration_class6'
    | 'student_registration_class8'
    | 'student_registration_junior_scholarship'
    | 'student_registration_ssc';
  settingsModel: 'class6_reg' | 'class8_reg' | 'junior_scholarship_reg' | 'ssc_reg';
  /** Year column on the student table (class 9: `ssc_batch`, a string). */
  yearField: 'class6_year' | 'class8_year' | 'jse_year' | 'ssc_batch';
  /** Year column on the settings table (`ssc_year` for class 9, always an int). */
  settingsYearField: 'class6_year' | 'class8_year' | 'jse_year' | 'ssc_year';
  yearKind: 'int' | 'string';
  /** Student-table column that holds the photo key. */
  photoField: 'photo' | 'photo_path';
  photoKeyStyle: 'section-roll' | 'timestamp';
  photoYearFallback: 'current' | 'unknown';
  r2ClassSlug: string;
  /** Public preview page the PDF QR code links to. */
  previewPath: string;
  /** Class 6 lists unpaginated unless `page`/`limit` is sent; the others always paginate. */
  alwaysPaginate: boolean;
  importClassNumber: 6 | 8 | 9;
  yearRequiredMessage: string;
  /** Form payload / query keys that may carry the year (first present wins). */
  bodyYearKeys: string[];
  queryYearKeys: string[];
  schemas: { form: ZodTypeAny; status: ZodTypeAny; settings: ZodTypeAny };
  files: { excel: string; photosZipPrefix: string; pdfPrefix: string };
  settings: {
    /** Class the enrollment-derived classmates list is read from. */
    studentClass: 6 | 8 | 9;
    bodyYearKeys: string[];
    queryYearKeys: string[];
    yearRequiredMessage: string;
    noticeKeyPrefix: string;
    /** Enrollment year the stored settings year maps to (class 9: SSC year - 2). */
    enrollmentYearFromStored: (storedYear: number | null) => number | null;
    /** Extra response fields mirroring the stored year (class 9: class9_year). */
    responseYearAliases?: string[];
  };
  pdf: {
    title: (year: string | number) => string;
    docTitle: string;
    documentsHeaderBn: string;
    detailRows: (registration: any, h: PdfRowHelpers) => Array<[string, string]>;
  };
  /** API payload → DB columns (strips UI-only keys and alias year keys). */
  mapIncoming: (data: any) => any;
  /** DB row → API shape. Default: unchanged. */
  mapOutgoing?: (row: any) => any;
  /** Extra columns of the "Student List" import sheet. */
  buildImportExtra?: (reg: any) => { group: any; has_stipend: string };
}

/** Provider token holding every program (see `RegistrationProgramRegistry`). */
export const REGISTRATION_PROGRAMS = Symbol('REGISTRATION_PROGRAMS');

const UI_ONLY_KEYS = [
  'same_as_permanent',
  'guardian_address_same_as_permanent',
  'guardian_is_not_father',
] as const;

export const stripUiKeys = (data: any) => {
  const out = { ...data };
  for (const key of UI_ONLY_KEYS) delete out[key];
  return out;
};

export const stripAliasYears = (data: any, yearField: string, bodyYearKeys: string[]) => {
  const out = stripUiKeys(data);
  for (const key of bodyYearKeys) {
    if (key !== yearField) delete out[key];
  }
  return out;
};

/** First non-empty value among `keys`. */
export const pickYear = (source: Record<string, unknown>, keys: string[]): unknown => {
  for (const key of keys) {
    if (source[key] != null && source[key] !== '') return source[key];
  }
  return undefined;
};

export const coerceYear = (program: RegistrationProgram, raw: unknown) =>
  program.yearKind === 'int' ? parseInt(String(raw), 10) : String(raw);

/** `?year` filters shared by the list and the exports. */
export function registrationFilterWhere(
  schoolId: number,
  program: RegistrationProgram,
  query: any,
) {
  const where: any = { school_id: schoolId };
  const year = pickYear(query ?? {}, program.queryYearKeys);
  if (year != null && year !== '') where[program.yearField] = coerceYear(program, year);
  if (query.section) where.section = query.section;
  if (query.status && query.status !== 'all') where.status = query.status;
  return where;
}
