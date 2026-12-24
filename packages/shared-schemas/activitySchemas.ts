/** Activity record: what an entry can be about and what was done. Labels are what the page shows. */
export const ACTIVITY_AREAS = {
  attendance: 'Attendance',
  marks: 'Marks',
  exams: 'Exams',
  results: 'Results',
  students: 'Students',
  teachers: 'Teachers',
  staff: 'Staff',
  classes: 'Classes and subjects',
  admission: 'Admission',
  registration: 'Registration',
  fees: 'Fees',
  accounts: 'Accounts',
  sms: 'SMS',
  notices: 'Notices',
  events: 'Events and holidays',
  gallery: 'Gallery',
  certificates: 'Certificates',
  documents: 'Documents',
  settings: 'Settings',
  billing: 'Billing',
  sign_in: 'Sign-in',
} as const;
export type ActivityArea = keyof typeof ACTIVITY_AREAS;

export const ACTIVITY_ACTIONS = {
  added: 'Added',
  changed: 'Changed',
  deleted: 'Deleted',
  sent: 'Sent',
  signed_in: 'Sign-ins',
  failed: 'Failed sign-ins',
} as const;
export type ActivityAction = keyof typeof ACTIVITY_ACTIONS;

/**
 * Who did it. `public` is someone using a form on the school's website, `unknown` a failed sign-in
 * (nobody is signed in, so the entry never points at the owner of that login).
 */
export type ActivityRole = 'admin' | 'teacher' | 'student' | 'super_admin' | 'public' | 'unknown';

/** One value that changed. `who` names the student when one save covers many. */
export interface ActivityChange {
  who?: string;
  roll?: number;
  label: string;
  before: string | null;
  after: string | null;
}

export interface ActivityChanges {
  /** Old and new values. At most ACTIVITY_CHANGES_MAX; `more` counts the rest. */
  changed?: ActivityChange[];
  /** Values saved for the first time, so without an old one. */
  first?: ActivityChange[];
  /** Totals of a bulk save, e.g. Present 38. */
  counts?: { label: string; value: number }[];
  more?: number;
}
export const ACTIVITY_CHANGES_MAX = 200;

export interface ActivityDevice {
  browser?: string;
  os?: string;
  type?: string;
  name?: string;
}

export interface ActivityItem {
  id: number;
  /** ISO time. For repeated failed sign-ins: the last try, with `first_at` the first. */
  at: string;
  first_at: string | null;
  tries: number;
  actor: { role: ActivityRole; id: number | null; name: string | null };
  area: ActivityArea;
  action: ActivityAction;
  title: string;
  detail: string | null;
  client: 'native' | 'web';
  device: ActivityDevice | null;
  /** Nearest city of the internet connection, null when unknown. */
  location: string | null;
  /** Sign-ins only, and only for the super admin. */
  ip?: string | null;
  /** Super admin list only. Null: it applied to every school. */
  school?: { id: number; name: string } | null;
}

export interface ActivityEntry extends ActivityItem {
  changes: ActivityChanges | null;
}

export interface ActivityPage {
  items: ActivityItem[];
  page: number;
  limit: number;
  total: number;
}

/** A choice of the "Who" filter; `key` goes back as `who`. */
export interface ActivityPerson {
  key: string;
  name: string;
  role: ActivityRole;
}
