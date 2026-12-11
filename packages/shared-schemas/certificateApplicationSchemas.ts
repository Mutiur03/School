import { z } from 'zod';
import {
  ADDRESS_TEXT,
  BANGLA_ADDRESS,
  BANGLA_ONLY,
  BIRTH_REG_NO,
  NID,
  PHONE_NUMBER,
  REGISTRATION_NO,
} from './regex.js';

/** Application to the headmaster for the documents of a board exam the student passed. */
export const APPLICATION_EXAMS = ['SSC', 'JSC'] as const;
export const APPLICATION_FIRST_YEAR = 1980;
/** JSC was held from 2010 through 2020. */
export const APPLICATION_JSC_YEARS = [2010, 2020] as const;
export const APPLICATION_GENDERS = ['Male', 'Female'] as const;

/** Exams that were held in a passing year. */
export const applicationExamOptions = (year: number): string[] =>
  year >= APPLICATION_JSC_YEARS[0] && year <= APPLICATION_JSC_YEARS[1] ? ['SSC', 'JSC'] : ['SSC'];

/** Documents one can apply for (একাডেমিক ট্রান্সক্রিপ্ট, সনদপত্র). */
export const APPLICATION_DOCUMENTS = ['transcript', 'certificate'] as const;
export type ApplicationDocument = (typeof APPLICATION_DOCUMENTS)[number];
export const APPLICATION_DOCUMENT_LABELS: Record<ApplicationDocument, { en: string; bn: string }> =
  {
    transcript: { en: 'Academic transcript', bn: 'একাডেমিক ট্রান্সক্রিপ্ট' },
    certificate: { en: 'Certificate', bn: 'সনদপত্র' },
  };

/** The applicant's identity document: NID (10, 13 or 17 digits) or birth registration (17 digits). */
export const APPLICANT_ID_TYPES = ['nid', 'birth_reg'] as const;
export type ApplicantIdType = (typeof APPLICANT_ID_TYPES)[number];
export const APPLICANT_ID_TYPE_LABELS: Record<ApplicantIdType, { en: string; bn: string }> = {
  nid: { en: 'NID', bn: 'এনআইডি' },
  birth_reg: { en: 'Birth registration', bn: 'জন্মনিবন্ধন' },
};

/** Who signs the application: a parent, sibling or grandparent of the student (never the student). */
export const APPLICANT_RELATIONS = [
  'father',
  'mother',
  'brother',
  'sister',
  'dada',
  'dadi',
  'nana',
  'nani',
] as const;
export type ApplicantRelation = (typeof APPLICANT_RELATIONS)[number];
export const APPLICANT_RELATION_LABELS: Record<ApplicantRelation, { en: string; bn: string }> = {
  father: { en: 'Father', bn: 'পিতা' },
  mother: { en: 'Mother', bn: 'মাতা' },
  brother: { en: 'Brother', bn: 'ভাই' },
  sister: { en: 'Sister', bn: 'বোন' },
  dada: { en: "Grandfather (father's side)", bn: 'দাদা' },
  dadi: { en: "Grandmother (father's side)", bn: 'দাদি' },
  nana: { en: "Grandfather (mother's side)", bn: 'নানা' },
  nani: { en: "Grandmother (mother's side)", bn: 'নানি' },
};
/** Father and mother are already named on the form; everyone else gives their own name. */
export const applicantNeedsName = (r: ApplicantRelation) => r !== 'father' && r !== 'mother';

const banglaName = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(150)
    .regex(BANGLA_ONLY, `${label} must be in Bangla`);
const banglaAddress = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(200)
    .regex(BANGLA_ADDRESS, `${label} must be in Bangla`);
const place = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(50)
    .regex(ADDRESS_TEXT, `Select a valid ${label.toLowerCase()}`);

/**
 * Bangla only: the PDF is a Bangla letter. A father/mother applicant is named by the father/mother
 * name, anyone else gives their own; address, mobile and NID are the applicant's.
 */
export const certificateApplicationSchema = z
  .object({
    exam: z.enum(APPLICATION_EXAMS, 'Select exam'),
    passing_year: z.coerce
      .number('Passing year is required')
      .int()
      .min(APPLICATION_FIRST_YEAR, 'Invalid passing year')
      .max(new Date().getFullYear(), 'Passing year cannot be in the future'),
    roll: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Roll number must be 6 digits'),
    registration_no: z
      .string()
      .trim()
      .regex(REGISTRATION_NO, 'Registration number must be 10 digits'),
    student_name_bn: banglaName("Student's name"),
    father_name_bn: banglaName("Father's name"),
    mother_name_bn: banglaName("Mother's name"),
    /** Only needed for co-ed schools; boys'/girls' schools derive it server-side. */
    gender: z.enum(APPLICATION_GENDERS, 'Select gender').optional(),
    applicant_relation: z.enum(APPLICANT_RELATIONS, 'Select who is applying'),
    applicant_name_bn: z.string().trim().optional(),
    address_district: place('District'),
    address_upazila: place('Upazila'),
    address_post_office_bn: banglaAddress('Post office'),
    address_village_road_bn: banglaAddress('Village/Road/House no'),
    mobile: z
      .string()
      .trim()
      .regex(PHONE_NUMBER, 'Mobile number must be 11 digits and start with 01'),
    applicant_id_type: z.enum(APPLICANT_ID_TYPES, 'Select NID or birth registration'),
    /** The applicant's NID or birth registration number, per `applicant_id_type`. */
    applicant_id_no: z.string().trim().min(1, 'NID / Birth registration number is required'),
    documents: z
      .array(z.enum(APPLICATION_DOCUMENTS))
      .min(1, 'Select at least one document')
      .refine((v) => new Set(v).size === v.length, 'Each document only once'),
  })
  .superRefine((d, ctx) => {
    const birthReg = d.applicant_id_type === 'birth_reg';
    if (!(birthReg ? BIRTH_REG_NO : NID).test(d.applicant_id_no)) {
      ctx.addIssue({
        code: 'custom',
        path: ['applicant_id_no'],
        message: birthReg
          ? 'Birth registration number must be 17 digits'
          : 'NID must be 10, 13 or 17 digits',
      });
    }
    if (!applicationExamOptions(d.passing_year).includes(d.exam)) {
      ctx.addIssue({
        code: 'custom',
        path: ['exam'],
        message: `Not held in ${d.passing_year}`,
      });
    }
    if (!applicantNeedsName(d.applicant_relation)) return;
    const name = banglaName("Applicant's name").safeParse(d.applicant_name_bn ?? '');
    if (!name.success) {
      ctx.addIssue({
        code: 'custom',
        path: ['applicant_name_bn'],
        message: name.error.issues[0].message,
      });
    }
  })
  // Father/mother use the name above; drop one left over from an earlier choice.
  .transform(({ applicant_name_bn, ...d }) =>
    applicantNeedsName(d.applicant_relation) ? { ...d, applicant_name_bn } : d,
  );

export type CertificateApplicationInput = z.input<typeof certificateApplicationSchema>;
export type CertificateApplicationData = z.output<typeof certificateApplicationSchema>;
