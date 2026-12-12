import type { AdmissionClassSettings, SchoolClass } from '@school/shared-schemas';
export type Syllabus = {
  id: number;
  class: number;
  year: number;
  pdf_url: string;
  download_url: string;
  public_id: string;
  created_at: string;
};

export type NoticeItem = {
  id: number;
  title: string;
  /** Message shown above the PDF; a notice has a message, a PDF or both. */
  body?: string | null;
  created_at: string;
  download_url: string | null;
  file: string | null;
};

export type Head = {
  head_message: string;
  head_role?: string | null;
  teacher: {
    name: string;
    image: string;
  };
};

type SubDropdownItem = {
  id: string;
  href: string;
  text: string;
};

type DropdownItem = {
  id: string;
  href: string;
  text: string;
  className?: string;
  hasChildren?: boolean;
  subDropdown?: SubDropdownItem[];
};

export type MenuItem = {
  id: string;
  className: string;
  href: string;
  text: string;
  icon?: string;
  isHome?: boolean;
  dropdown?: DropdownItem[];
};

export type SchoolAssets = {
  logo?: string;
  headerLogo?: string;
  banners?: string[];
};

export type SchoolMap = {
  embedUrl?: string;
};

export type SchoolName = {
  en: string;
  bn: string;
  shortEn: string;
};

export type SchoolContact = {
  website: string;
  email: string;
  phone: string;
  address: string;
  district: string;
  upazila: string;
};

export type SchoolIdentifiers = {
  eiin: string;
  centerCode: string;
  schoolCode: string;
};

export type SchoolHistory = {
  established: string;
  nationalized: string;
};

export type SchoolAcademic = {
  grades: string;
  ageRange: string;
  subjects: string;
  enrollment: string;
  studentTeacherRatio: string;
  medium: string;
  board: string;
  ownership: string;
  gender: string;
  headmaster: string;
  colors: string;
  campusArea: string;
  playgroundArea: string;
};

export type SchoolSidebarLink = {
  title: string;
  url: string;
};

export type SchoolHotline = {
  title: string;
  image: string;
};

export type SchoolSidebarLinks = {
  important: SchoolSidebarLink[];
  quick: SchoolSidebarLink[];
  useful: SchoolSidebarLink[];
  hotlines: SchoolHotline[];
};

export type SchoolDescriptions = {
  main: string;
  sub: string;
};

export type SchoolSeoConfig = {
  title?: string;
  description?: string;
  keywords?: string[];
  image?: string;
  canonicalUrl?: string;
  noIndex?: boolean;
};

/** Portal links come from the school record; a missing value hides its link. */
export type SchoolLinks = {
  results?: string;
  teacherLogin?: string;
  studentLogin?: string;
};

export type SchoolConfig = {
  name: SchoolName;
  contact: SchoolContact;
  identifiers: SchoolIdentifiers;
  history: SchoolHistory;
  academic: SchoolAcademic;
  links: SchoolLinks;
  sidebarLinks: SchoolSidebarLinks;
  /** The school's classes in order (grade number; -2 Play, -1 Nursery, 0 KG). */
  classes: SchoolClass[];
  descriptions: SchoolDescriptions;
  assets: SchoolAssets;
  map: SchoolMap;
  seo?: SchoolSeoConfig;
  gaMeasurementId?: string;
  backendBaseUrl?: string;
};

export type Teacher = {
  id: number;
  name: string;
  designation?: string;
  email?: string;
  phone?: string;
  address?: string;
  subject?: string;
  image?: string;
  available?: boolean;
};

export type Staff = {
  id: number;
  name: string;
  designation?: string | null;
  email?: string | null;
  phone?: string;
  address?: string | null;
  image?: string | null;
};
export interface AdmissionData {
  preview_url: string;
  download_url: string;
  admission_open: boolean;
  admission_year?: number;
  class_list?: string | null;
  class_settings?: AdmissionClassSettings;
  [key: string]: unknown;
}
