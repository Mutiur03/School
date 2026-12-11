import {
  class6RegistrationSettingsSchema,
  class6RegistrationStatusSchema,
  registrationSchema,
} from '@school/shared-schemas';
import { juniorRows, prevSchoolInfoRow } from './pdf-rows.js';
import { stripAliasYears, type RegistrationProgram } from './registration-program.js';

export const class6Program: RegistrationProgram = {
  key: 'class-6',
  label: 'Class 6',
  studentModel: 'student_registration_class6',
  settingsModel: 'class6_reg',
  yearField: 'class6_year',
  settingsYearField: 'class6_year',
  yearKind: 'int',
  photoField: 'photo',
  photoKeyStyle: 'section-roll',
  photoYearFallback: 'current',
  r2ClassSlug: 'class-6',
  previewPath: '/preview/class6/',
  alwaysPaginate: false,
  importClassNumber: 6,
  yearRequiredMessage: 'Academic year is required',
  bodyYearKeys: ['class6_year'],
  queryYearKeys: ['class6_year'],
  schemas: {
    form: registrationSchema,
    status: class6RegistrationStatusSchema,
    settings: class6RegistrationSettingsSchema,
  },
  files: {
    excel: 'Class6_Registrations.xlsx',
    photosZipPrefix: 'Class6_Photos',
    pdfPrefix: 'Class6_Reg',
  },
  settings: {
    studentClass: 6,
    bodyYearKeys: ['class6_year'],
    queryYearKeys: ['class6_year', 'year'],
    yearRequiredMessage: 'Academic year is required for Class 6 registration settings',
    noticeKeyPrefix: 'notice-class-6',
    enrollmentYearFromStored: (y) => y,
  },
  pdf: {
    title: (year) => `Student's Information for Registration of Class Six ${year}`,
    docTitle: 'Class 6 Registration Info',
    documentsHeaderBn: '* প্রিন্টকৃত ফরমের সাথে যেসব কাগজপত্র সংযুক্ত করতে হবে:',
    detailRows: (reg, h) => juniorRows(reg, h, prevSchoolInfoRow(reg, h), 'ষষ্ঠ'),
  },
  mapIncoming: (data) => stripAliasYears(data, 'class6_year', ['class6_year']),
};
