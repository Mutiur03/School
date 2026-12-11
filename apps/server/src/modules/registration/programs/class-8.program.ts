import {
  class8RegistrationSettingsSchema,
  class8RegistrationStatusSchema,
  registrationSchemaClass8,
} from '@school/shared-schemas';
import { classSixInfoRow, juniorRows } from './pdf-rows.js';
import { stripAliasYears, type RegistrationProgram } from './registration-program.js';

export const class8Program: RegistrationProgram = {
  key: 'class-8',
  label: 'Class 8',
  studentModel: 'student_registration_class8',
  settingsModel: 'class8_reg',
  yearField: 'class8_year',
  settingsYearField: 'class8_year',
  yearKind: 'int',
  photoField: 'photo',
  photoKeyStyle: 'timestamp',
  photoYearFallback: 'unknown',
  r2ClassSlug: 'class-8',
  previewPath: '/preview/class8/',
  alwaysPaginate: true,
  importClassNumber: 8,
  yearRequiredMessage: 'Academic year is required',
  bodyYearKeys: ['class8_year'],
  queryYearKeys: ['class8_year'],
  schemas: {
    form: registrationSchemaClass8,
    status: class8RegistrationStatusSchema,
    settings: class8RegistrationSettingsSchema,
  },
  files: {
    excel: 'Class8_Registrations.xlsx',
    photosZipPrefix: 'Class8_Photos',
    pdfPrefix: 'Class8_Reg',
  },
  settings: {
    studentClass: 8,
    bodyYearKeys: ['class8_year'],
    queryYearKeys: ['class8_year', 'year'],
    yearRequiredMessage: 'Academic year is required for Class 8 registration settings',
    noticeKeyPrefix: 'notice-class-8',
    enrollmentYearFromStored: (y) => y,
  },
  pdf: {
    title: (year) => `Student's Information for Registration of Class Eight ${year}`,
    docTitle: 'Class 8 Registration Info',
    documentsHeaderBn: '* প্রিন্টকৃত ফরমের সাথে সাথে যেসব স্পষ্ট কাগজপত্র সংযুক্ত করেত হবে:',
    detailRows: (reg, h) => juniorRows(reg, h, classSixInfoRow(reg, h), 'অষ্টম'),
  },
  mapIncoming: (data) => stripAliasYears(data, 'class8_year', ['class8_year']),
};
