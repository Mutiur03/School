import { z } from 'zod';
import {
  ADDRESS_TEXT,
  BANGLA_ADDRESS,
  BANGLA_ONLY,
  NAME,
  NID,
  PHONE_NUMBER,
  POST_CODE,
  REGISTRATION_NO,
} from './regex.js';
import { isValidDateOfBirth } from './utils.js';

/** "board" = JSC/SSC pass testimonial, "class" = annual-exam pass testimonial (class X → X+1). */
export const TESTIMONIAL_KINDS = ['board', 'class'] as const;
export const TESTIMONIAL_BOARD_EXAMS = ['SSC', 'JSC'] as const;
export const TESTIMONIAL_GENDERS = ['Male', 'Female'] as const;
/** JSC was used for Class 8 from 2010 through 2020. */
export const TESTIMONIAL_JSC_START_YEAR = 2010;
export const TESTIMONIAL_LAST_JSC_YEAR = 2020;
export const TESTIMONIAL_FIRST_YEAR = 1980;

export type TestimonialKind = (typeof TESTIMONIAL_KINDS)[number];

/**
 * Exams/classes a student can pick for a kind + passing year. `classes` = the school's class
 * numbers: SSC needs class 10, JSC class 8; a class testimonial is for any class but the last
 * (it says "from class X to class X+1"). Without `classes`, a 6-10 school is assumed.
 */
export function testimonialExamOptions(
  kind: TestimonialKind,
  year: number,
  classes: readonly number[] = [6, 7, 8, 9, 10],
): string[] {
  const jscEra = year >= TESTIMONIAL_JSC_START_YEAR && year <= TESTIMONIAL_LAST_JSC_YEAR;
  if (kind === 'board') {
    return [
      ...(classes.includes(10) ? ['SSC'] : []),
      ...(jscEra && classes.includes(8) ? ['JSC'] : []),
    ];
  }
  const last = Math.max(...classes);
  // 9 → 10 and 11 → 12 are one board cycle (SSC / HSC), so they get no class testimonial.
  return classes
    .filter((c) => c !== last && c !== 9 && c !== 11 && !(jscEra && c === 8))
    .sort((a, b) => a - b)
    .map(String);
}

export function testimonialRequiresRollRegistration(exam: string, year: number) {
  return exam === 'SSC' || exam === 'JSC' || (exam === '8' && year > TESTIMONIAL_LAST_JSC_YEAR);
}

const banglaName = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(150)
    .regex(BANGLA_ONLY, `${label} must be in Bangla`);
const englishName = (label: string) =>
  z.string().trim().min(1, `${label} is required`).regex(NAME, `${label} must be in English`);
const banglaAddress = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(200)
    .regex(BANGLA_ADDRESS, `${label} must be in Bangla`);
const englishAddress = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(100)
    .regex(ADDRESS_TEXT, `${label} must be a valid address`);
const place = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(50)
    .regex(ADDRESS_TEXT, `Select a valid ${label.toLowerCase()}`);

export const testimonialSchema = z
  .object({
    kind: z.enum(TESTIMONIAL_KINDS, 'Select certificate type'),
    exam: z.string().trim().min(1, 'Select exam / class'),
    passing_year: z.coerce
      .number('Passing year is required')
      .int()
      .min(TESTIMONIAL_FIRST_YEAR, 'Invalid passing year')
      .max(new Date().getFullYear(), 'Passing year cannot be in the future'),
    student_name_bn: banglaName("Student's name (Bangla)"),
    student_name_en: englishName("Student's name (English)"),
    father_name_bn: banglaName("Father's name (Bangla)"),
    father_name_en: englishName("Father's name (English)"),
    mother_name_bn: banglaName("Mother's name (Bangla)"),
    mother_name_en: englishName("Mother's name (English)"),
    address_district: place('District'),
    address_upazila: place('Upazila'),
    address_post_office: englishAddress('Post office'),
    address_post_office_bn: banglaAddress('Post office (Bangla)'),
    address_post_code: z.string().trim().regex(POST_CODE, 'Post code must be 4 digits'),
    address_village_road: englishAddress('Village/Road/House no'),
    address_village_road_bn: banglaAddress('Village/Road/House no (Bangla)'),
    mobile: z
      .string()
      .trim()
      .regex(PHONE_NUMBER, 'Mobile number must be 11 digits and start with 01'),
    /** Birth registration (17 digits) or NID (10/13/17 digits). */
    birth_reg_no: z
      .string()
      .trim()
      .min(1, 'Birth Registration / NID number is required')
      .regex(NID, 'Must be 10, 13 or 17 digits'),
    /** Only needed for co-ed schools; boys'/girls' schools derive it server-side. */
    gender: z.enum(TESTIMONIAL_GENDERS, 'Select gender').optional(),
    dob: z.string().trim().refine(isValidDateOfBirth, 'Enter a valid date of birth'),
    roll: z.string().trim().optional(),
    registration_no: z.string().trim().optional(),
    gpa: z.string().trim().optional(),
  })
  // The exam picked decides the kind; never trust a stale/mismatched `kind` from the client.
  .transform((d) => ({
    ...d,
    kind: (d.exam === 'SSC' || d.exam === 'JSC' ? 'board' : 'class') as TestimonialKind,
  }))
  .superRefine((d, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (!testimonialExamOptions(d.kind, d.passing_year).includes(d.exam)) {
      issue('exam', `Not available for passing year ${d.passing_year}`);
    }
    if (testimonialRequiresRollRegistration(d.exam, d.passing_year)) {
      if (!d.roll || !/^\d{6}$/.test(d.roll)) issue('roll', 'Roll number must be 6 digits');
      if (!d.registration_no || !REGISTRATION_NO.test(d.registration_no)) {
        issue('registration_no', 'Registration number must be 10 digits');
      }
    }
    if (d.kind !== 'board') return;
    const gpa = Number(d.gpa);
    if (!d.gpa || !/^\d(\.\d{1,2})?$/.test(d.gpa) || gpa < 1 || gpa > 5)
      issue('gpa', 'GPA must be 1.00 – 5.00');
  });

export type TestimonialInput = z.input<typeof testimonialSchema>;
export type TestimonialData = z.output<typeof testimonialSchema>;
