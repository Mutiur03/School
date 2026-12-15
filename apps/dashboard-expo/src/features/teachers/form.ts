/** Add / edit teacher form model (teacherFormSchema from packages/shared-schemas). */
import type { TeacherFormSchemaData } from '@school/shared-schemas';
import type { TeacherInput, TeacherRow } from '@/lib/api';

export type TeacherFormValues = TeacherFormSchemaData;

export const teacherDefaults = (t?: TeacherRow | null): TeacherFormValues => ({
  name: t?.name ?? '',
  email: t?.email ?? '',
  phone: t?.phone ?? '',
  designation: t?.designation ?? '',
  address: t?.address ?? '',
});

/** Same trimming the schema applies; email lower-cased (the server matches it exactly). */
export const toTeacherInput = (v: TeacherFormValues): TeacherInput => ({
  name: v.name.trim(),
  email: v.email.trim().toLowerCase(),
  phone: v.phone.trim(),
  designation: v.designation.trim(),
  address: v.address.trim(),
});

export const TEACHER_DESIGNATIONS = [
  'Headmaster',
  'Assistant Headmaster',
  'Headmaster (Incharge)',
  'Senior Teacher',
  'Assistant Teacher',
] as const;

/** The fixed designations plus any other value already saved on a teacher. */
export const designationChoices = (rows: readonly TeacherRow[]): string[] => [
  ...new Set([
    ...TEACHER_DESIGNATIONS,
    ...rows.map((t) => t.designation).filter((d): d is string => !!d),
  ]),
];
