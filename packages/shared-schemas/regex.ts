export const BANGLA_ONLY = /^[\u0980-\u09FF\s.,:-]+$/;
export const PHONE_NUMBER = /^01\d{9}$/;
export const NID = /^(?:\d{10}|\d{13}|\d{17})$/;
export const BIRTH_REG_NO = /^\d{17}$/;
export const POST_CODE = /^\d{4}$/;
export const REGISTRATION_NO = /^\d{10}$/;
export const ROLL_NUMBER = /^\d{1,6}$/;

export const NAME = /^[A-Za-z][A-Za-z\s.,'()-]{0,99}$/;
export const SUBJECT_NAME = /^[A-Za-z0-9][A-Za-z0-9 .()&/'-]{1,98}[A-Za-z0-9).]$/;
/** Class number as text: -2 Play, -1 Nursery, 0 KG, 1-12. */
export const CLASS_NUM = /^(?:-[12]|[0-9]|1[0-2])$/;
/** Section name (letters/digits, up to 20); '' = class has no sections. */
export const SECTION = /^(?:[\p{L}\p{N}][\p{L}\p{N} .-]{0,19})?$/u;
export const ADDRESS_TEXT = /^[A-Za-z0-9\s,./()'-]{2,100}$/;
export const BANGLA_ADDRESS = /^[ঀ-৿0-9\s,./()'-]{2,200}$/;
export const DESIGNATION = /^[A-Za-z][A-Za-z0-9\s!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]{0,49}$/;
export const USERNAME = /^[A-Za-z0-9_.@-]+$/;
// eslint-disable-next-line no-control-regex -- validates full ASCII range for legacy inputs
export const ASCII_ONLY = /^[\u0000-\u007F]+$/;
export const EMAIL = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
export const LOGIN_ID = /^\d{6}$/;

export const ENGLISH_FILTER = /[^A-Za-z.,():\-\s]/g;
export const ADDRESS_FILTER = /[^A-Za-z0-9\s,./()'-]/g;
export const BANGLA_FILTER = /[^\u0980-\u09FF.,():\-\s]/g;
export const NUMERIC_FILTER = /[^\d]/g;

export function filterEnglishInput(value: string) {
  return value.replace(ENGLISH_FILTER, '').replace(/\s+/g, ' ').trimStart();
}

export function filterAddressInput(value: string) {
  return value.replace(ADDRESS_FILTER, '').replace(/\s+/g, ' ').trimStart();
}

export function sentenceCaseAddressInput(value: unknown, trimEnd = true) {
  let normalized = filterAddressInput(String(value ?? ''));
  if (trimEnd) normalized = normalized.trim();
  return normalized.toLowerCase().replace(/[A-Za-z]/, (char) => char.toUpperCase());
}

export function filterBanglaInput(value: string) {
  return value.replace(BANGLA_FILTER, '').replace(/\s+/g, ' ').trimStart();
}

export function filterNumericInput(value: string) {
  return value.replace(NUMERIC_FILTER, '').replace(/\s+/g, '').trimStart();
}

export const bloodGroups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

/** Canonical display/storage order for class 9–10 groups. */
export const VALID_GROUPS = ['Science', 'Humanities', 'Commerce'] as const;

export type ValidGroup = (typeof VALID_GROUPS)[number];

/** Parse comma-separated groups and return them in {@link VALID_GROUPS} order. */
export function formatSubjectGroups(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const selected = new Set(
    value
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean),
  );
  const sorted = VALID_GROUPS.filter((group) => selected.has(group));
  return sorted.length === 0 ? null : sorted.join(', ');
}

export const RELIGION = ['Islam', 'Hinduism', 'Christianity', 'Buddhism'] as const;
