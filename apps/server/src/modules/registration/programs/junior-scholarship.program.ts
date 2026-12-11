import {
  juniorScholarshipRegistrationSettingsSchema,
  juniorScholarshipRegistrationStatusSchema,
  registrationSchemaJuniorScholarship,
} from '@school/shared-schemas';
import { classSixInfoRow, juniorRows } from './pdf-rows.js';
import { stripAliasYears, type RegistrationProgram } from './registration-program.js';

export const juniorScholarshipProgram: RegistrationProgram = {
  key: 'junior-scholarship',
  label: 'Junior Scholarship',
  studentModel: 'student_registration_junior_scholarship',
  settingsModel: 'junior_scholarship_reg',
  yearField: 'jse_year',
  settingsYearField: 'jse_year',
  yearKind: 'int',
  photoField: 'photo',
  photoKeyStyle: 'timestamp',
  photoYearFallback: 'unknown',
  r2ClassSlug: 'junior-scholarship',
  previewPath: '/preview/junior-scholarship/',
  alwaysPaginate: true,
  importClassNumber: 8,
  yearRequiredMessage: 'Exam year is required',
  bodyYearKeys: ['jse_year'],
  queryYearKeys: ['jse_year'],
  schemas: {
    form: registrationSchemaJuniorScholarship,
    status: juniorScholarshipRegistrationStatusSchema,
    settings: juniorScholarshipRegistrationSettingsSchema,
  },
  files: {
    excel: 'JuniorScholarship_Registrations.xlsx',
    photosZipPrefix: 'JuniorScholarship_Photos',
    pdfPrefix: 'JuniorScholarship_Form',
  },
  settings: {
    studentClass: 8,
    bodyYearKeys: ['jse_year'],
    queryYearKeys: ['jse_year', 'year'],
    yearRequiredMessage: 'Exam year is required for Junior Scholarship settings',
    noticeKeyPrefix: 'notice-junior-scholarship',
    enrollmentYearFromStored: (y) => y,
  },
  pdf: {
    title: (year) => `Student's Information for Junior Scholarship Examination ${year}`,
    docTitle: 'Junior Scholarship Exam Form',
    documentsHeaderBn: '* প্রিন্টকৃত ফরমের সাথে সাথে যেসব স্পষ্ট কাগজপত্র সংযুক্ত করেত হবে:',
    detailRows: (reg, h) => juniorRows(reg, h, classSixInfoRow(reg, h), 'অষ্টম'),
  },
  mapIncoming: (data) => stripAliasYears(data, 'jse_year', ['jse_year']),
};
