import {
  class9RegistrationSettingsSchema,
  class9RegistrationStatusSchema,
  registrationSchemaClass9,
} from '@school/shared-schemas';
import { class9Rows } from './pdf-rows.js';
import { stripAliasYears, type RegistrationProgram } from './registration-program.js';

const YEAR_KEYS = ['ssc_batch', 'ssc_year', 'class9_year'];

/** Class 9 differs most: string `ssc_batch` year on students, `ssc_year` (int) on settings, `photo_path` column. */
export const class9Program: RegistrationProgram = {
  key: 'class-9',
  label: 'Class 9',
  studentModel: 'student_registration_ssc',
  settingsModel: 'ssc_reg',
  yearField: 'ssc_batch',
  settingsYearField: 'ssc_year',
  yearKind: 'string',
  photoField: 'photo_path',
  photoKeyStyle: 'timestamp',
  photoYearFallback: 'unknown',
  r2ClassSlug: 'class-9',
  previewPath: '/preview/class9/',
  alwaysPaginate: true,
  importClassNumber: 9,
  yearRequiredMessage: 'SSC year is required',
  bodyYearKeys: YEAR_KEYS,
  queryYearKeys: YEAR_KEYS,
  schemas: {
    form: registrationSchemaClass9,
    status: class9RegistrationStatusSchema,
    settings: class9RegistrationSettingsSchema,
  },
  files: {
    excel: 'Class9_Registrations.xlsx',
    photosZipPrefix: 'Class_9_Photos',
    pdfPrefix: 'Class9_Reg',
  },
  settings: {
    studentClass: 9,
    bodyYearKeys: ['ssc_year', 'class9_year'],
    queryYearKeys: ['ssc_year', 'class9_year', 'year'],
    yearRequiredMessage: 'SSC year is required for Class 9 registration settings',
    noticeKeyPrefix: 'notice-class-9',
    enrollmentYearFromStored: (y) => (y ? y - 2 : null),
    responseYearAliases: ['class9_year'],
  },
  pdf: {
    title: (year) => `Student's Information for Registration of SSC Exam ${year}`,
    docTitle: 'SSC Registration Info',
    documentsHeaderBn: '* প্রিন্টকৃত ফরমের সাথে যেসব কাগজপত্র সংযুক্ত করতে হবে:',
    detailRows: class9Rows,
  },
  mapOutgoing: (row) => ({ ...row, photo: row.photo_path }),
  mapIncoming: (data) => {
    const {
      photo,
      ssc_year: _sscYear,
      class9_year: _class9Year,
      ...rest
    } = stripAliasYears(data, 'ssc_batch', YEAR_KEYS);
    return { ...rest, photo_path: photo || '' };
  },
  buildImportExtra: (reg) => ({
    group: reg.group_class_nine,
    has_stipend: reg.upobritti === 'Yes' ? 'Yes' : 'No',
  }),
};
