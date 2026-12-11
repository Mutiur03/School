import { z } from 'zod';
import { registrationNoticeUploadSchema } from './class6RegistrationSchemas.js';

const ADMISSION_YEAR_MIN = 2000;
const ADMISSION_YEAR_MAX = 2100;

/** Settings + public forms: 4-digit calendar year (rejects empty → 0 coercion). */
export const admissionSettingsYearSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .pipe(
    z
      .string()
      .min(1, 'Admission year is required')
      .regex(/^\d{4}$/, 'Admission year must be a 4-digit year')
      .transform((v) => Number(v))
      .refine((y) => y >= ADMISSION_YEAR_MIN && y <= ADMISSION_YEAR_MAX, {
        message: `Admission year must be between ${ADMISSION_YEAR_MIN} and ${ADMISSION_YEAR_MAX}`,
      }),
  );

export const admissionSettingsSchema = z.object({
  admission_year: admissionSettingsYearSchema,
  admission_open: z.union([z.string(), z.boolean()]).optional(),
  instruction: z.string().optional(),
  attachment_instruction_class6: z.string().optional(),
  attachment_instruction_class7: z.string().optional(),
  attachment_instruction_class8: z.string().optional(),
  attachment_instruction_class9: z.string().optional(),
  ingikar: z.string().optional(),
  class_list: z.string().optional(),
  list_type_class6: z.string().optional(),
  list_type_class7: z.string().optional(),
  list_type_class8: z.string().optional(),
  list_type_class9: z.string().optional(),
  user_id_class6: z.string().optional(),
  user_id_class7: z.string().optional(),
  user_id_class8: z.string().optional(),
  user_id_class9: z.string().optional(),
  serial_no_class6: z.string().optional(),
  serial_no_class7: z.string().optional(),
  serial_no_class8: z.string().optional(),
  serial_no_class9: z.string().optional(),
  notice_key: z.string().nullable().optional(),
});

export const admissionNoticeUploadSchema = registrationNoticeUploadSchema.refine(
  (data) => data.filetype === 'application/pdf',
  { message: 'Only PDF files are allowed', path: ['filetype'] },
);

export const admissionPhotoUploadSchema = z.object({
  filename: z.string().min(1, 'Filename is required'),
  filetype: z.string().min(1, 'Filetype is required'),
  year: z.union([z.string(), z.number()]).optional(),
  admissionClass: z.string().optional(),
  listType: z.string().optional(),
  name: z.string().optional(),
  serialNo: z.string().optional(),
});

const formText = (max: number) => z.string().max(max).nullish();

/**
 * Public admission form (create + edit). Mirrors the `admission_form` columns the applicant may
 * set; anything else (id, status, school_id, timestamps) is stripped, so a public body can never
 * set them. Status changes go through `admissionFormStatusSchema`.
 */
export const admissionFormSchema = z.object({
  student_name_bn: formText(100),
  student_nick_name_bn: formText(50),
  student_name_en: formText(100),
  birth_reg_no: formText(17),
  registration_no: formText(50),
  father_name_bn: formText(100),
  father_name_en: formText(100),
  father_nid: formText(17),
  father_phone: formText(11),
  mother_name_bn: formText(100),
  mother_name_en: formText(100),
  mother_nid: formText(17),
  mother_phone: formText(11),
  birth_day: formText(2),
  birth_month: formText(2),
  blood_group: formText(10),
  email: formText(100),
  religion: formText(50),
  present_district: formText(50),
  present_upazila: formText(50),
  present_post_office: formText(100),
  present_post_code: formText(4),
  present_village_road: formText(200),
  permanent_district: formText(50),
  permanent_upazila: formText(50),
  permanent_post_office: formText(100),
  permanent_post_code: formText(4),
  permanent_village_road: formText(200),
  guardian_name: formText(100),
  guardian_phone: formText(11),
  guardian_relation: formText(50),
  guardian_nid: formText(17),
  guardian_district: formText(50),
  guardian_upazila: formText(50),
  guardian_post_office: formText(100),
  guardian_post_code: formText(4),
  guardian_village_road: formText(200),
  prev_school_name: formText(200),
  prev_school_district: formText(50),
  prev_school_upazila: formText(50),
  section_in_prev_school: formText(10),
  roll_in_prev_school: formText(20),
  prev_school_passing_year: formText(4),
  father_profession: formText(100),
  mother_profession: formText(100),
  parent_income: formText(100),
  admission_class: formText(50),
  list_type: formText(50),
  admission_user_id: formText(50),
  serial_no: formText(50),
  qouta: formText(50),
  whatsapp_number: formText(11),
  photo_path: formText(255),
  admission_year: admissionSettingsYearSchema.nullish(),
});

/** Admin: any status. The public applicant may only self-confirm (pending → approved). */
export const admissionFormStatusSchema = z.object({ status: z.enum(['pending', 'approved']) });

const admissionResultListTypeSchema = z.enum(['merit_list', 'waiting_list_1', 'waiting_list_2']);

const admissionResultYearSchema = z
  .union([z.string(), z.number()])
  .transform((value) => (typeof value === 'string' ? parseInt(value, 10) : value))
  .pipe(z.number().int().positive('Admission year must be a positive integer'));

const admissionResultUploadFileSchema = z.object({
  filename: z.string().trim().min(1, 'Filename is required'),
  contentType: z.string().trim().min(1, 'Content type is required'),
  fileSize: z
    .number()
    .positive('File size must be greater than 0')
    .max(5 * 1024 * 1024 * 1024, 'File size exceeds maximum allowed size'),
  type: admissionResultListTypeSchema,
});

export const admissionResultUploadRequestSchema = z.object({
  files: z.array(admissionResultUploadFileSchema).min(1, 'At least one file is required'),
  className: z.string().trim().min(1, 'Class name is required'),
  admissionYear: admissionResultYearSchema,
});

export const admissionResultCreateSchema = z.object({
  class_name: z.string().trim().min(1, 'Class name is required'),
  admission_year: admissionResultYearSchema,
  merit_list: z.string().nullable().optional(),
  waiting_list_1: z.string().nullable().optional(),
  waiting_list_2: z.string().nullable().optional(),
});

export const admissionResultUpdateSchema = z.object({
  class_name: z.string().trim().min(1, 'Class name is required').optional(),
  admission_year: admissionResultYearSchema.optional(),
  merit_list: z.string().nullable().optional(),
  waiting_list_1: z.string().nullable().optional(),
  waiting_list_2: z.string().nullable().optional(),
});

export const admissionResultMultipartSignSchema = z.object({
  key: z.string().trim().min(1, 'Key is required'),
  uploadId: z.string().trim().min(1, 'Upload ID is required'),
  partNumber: z
    .union([z.string(), z.number()])
    .transform((value) => (typeof value === 'string' ? parseInt(value, 10) : value))
    .pipe(z.number().int().positive('Part number must be a positive integer')),
});

export const admissionResultMultipartCompleteSchema = z.object({
  key: z.string().trim().min(1, 'Key is required'),
  uploadId: z.string().trim().min(1, 'Upload ID is required'),
  parts: z
    .array(
      z.object({
        ETag: z.string().min(1, 'ETag is required'),
        PartNumber: z.number().int().positive('Part number must be positive'),
      }),
    )
    .min(1, 'At least one part is required'),
});

export type AdmissionSettingsFormInput = z.input<typeof admissionSettingsSchema>;
export type AdmissionSettingsData = z.infer<typeof admissionSettingsSchema>;
export type AdmissionNoticeUploadData = z.infer<typeof admissionNoticeUploadSchema>;
export type AdmissionResultCreateData = z.infer<typeof admissionResultCreateSchema>;
export type AdmissionResultUpdateData = z.infer<typeof admissionResultUpdateSchema>;
export type AdmissionResultUploadRequestData = z.infer<typeof admissionResultUploadRequestSchema>;
export type AdmissionResultMultipartSignData = z.infer<typeof admissionResultMultipartSignSchema>;
export type AdmissionResultMultipartCompleteData = z.infer<
  typeof admissionResultMultipartCompleteSchema
>;
export type AdmissionFormData = z.infer<typeof admissionFormSchema>;
export type AdmissionFormStatusData = z.infer<typeof admissionFormStatusSchema>;
export type AdmissionPhotoUploadData = z.infer<typeof admissionPhotoUploadSchema>;

export const admissionSettingsDefaultValues: AdmissionSettingsFormInput = {
  admission_year: new Date().getFullYear(),
  admission_open: false,
  instruction: 'Please follow the instructions carefully',
  attachment_instruction_class6: '',
  attachment_instruction_class7: '',
  attachment_instruction_class8: '',
  attachment_instruction_class9: '',
  ingikar: '',
  class_list: '',
  list_type_class6: '',
  list_type_class7: '',
  list_type_class8: '',
  list_type_class9: '',
  user_id_class6: '',
  user_id_class7: '',
  user_id_class8: '',
  user_id_class9: '',
  serial_no_class6: '',
  serial_no_class7: '',
  serial_no_class8: '',
  serial_no_class9: '',
  notice_key: null,
};
