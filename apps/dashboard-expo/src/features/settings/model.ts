/**
 * Pure helpers for the Settings page (settings mockup): the school profile rows, the classes
 * summary and the one-line status of each linked settings page. No React, so tests cover them.
 */
import { classLabel } from '@school/shared-schemas';
import type {
  AdmissionSettings,
  PublicSchoolInfo,
  SchoolCode,
  SmsBalance,
  SmsSettings,
  Subscription,
} from '@/lib/api';
import { BILLING_STATUS_LABELS, formatBillingDate } from '@/features/billing/model';
import { namedClasses } from '@/features/content/model';

export interface Row {
  label: string;
  value: string;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** EIIN, codes, board, medium, type and year; rows with no value are left out. */
export function profileRows(info: PublicSchoolInfo): Row[] {
  const type = [text(info.ownership), text(info.gender)].filter(Boolean).join(' · ');
  const rows: Row[] = [
    { label: 'EIIN', value: text(info.eiin) },
    { label: 'School code', value: text(info.schoolCode) },
    { label: 'Exam centre code', value: text(info.centerCode) },
    { label: 'Board', value: text(info.board) },
    { label: 'Medium', value: text(info.medium) },
    { label: 'Type', value: type },
    { label: 'Established', value: info.establishedIn ? String(info.establishedIn) : '' },
  ];
  return rows.filter((r) => r.value);
}

export type ContactKind = 'phone' | 'email' | 'address' | 'website';

/** Phone, email, address and website; rows with no value are left out. */
export function contactRows(info: PublicSchoolInfo): (Row & { kind: ContactKind })[] {
  const rows: (Row & { kind: ContactKind })[] = [
    { kind: 'phone', label: 'Phone', value: text(info.phone) },
    { kind: 'email', label: 'Email', value: text(info.email) },
    { kind: 'address', label: 'Address', value: text(info.address) },
    { kind: 'website', label: 'Website', value: text(info.customDomain) },
  ];
  return rows.filter((r) => r.value);
}

/** "Lalbagh, Dhaka" from upazila and district. */
export function placeText(info: Pick<PublicSchoolInfo, 'upazila' | 'district'>): string {
  return [text(info.upazila), text(info.district)].filter(Boolean).join(', ');
}

/** "LBPHS · Lalbagh, Dhaka" under the school name on laptop and tablet. */
export function schoolLine(info: PublicSchoolInfo): string {
  return [text(info.shortName), placeText(info)].filter(Boolean).join(' · ');
}

/** "EIIN 108642 · Lalbagh, Dhaka" on the phone's school card. */
export function phoneSchoolLine(info: PublicSchoolInfo): string {
  const eiin = text(info.eiin);
  return [eiin ? `EIIN ${eiin}` : '', placeText(info)].filter(Boolean).join(' · ');
}

/** "Class 10", "Play", "KG": numbers for classes so the line stays short. */
const shortClass = (cls: number) => (cls > 0 ? `Class ${cls}` : classLabel(cls));

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Classes and sections: "Play to Class 10 · 12 classes · 21 sections" (`short` drops the class count). */
export function classesSummary(
  classes: readonly { class: number; sections?: readonly string[] | null }[],
  short = false,
): string {
  if (classes.length === 0) return 'No classes set yet';
  const sorted = [...classes].sort((a, b) => a.class - b.class);
  const first = sorted[0]!.class;
  const last = sorted[sorted.length - 1]!.class;
  const range = first === last ? shortClass(first) : `${shortClass(first)} to ${shortClass(last)}`;
  const sections = sorted.reduce((n, c) => n + (c.sections?.filter(Boolean).length ?? 0), 0);
  const count = short ? '' : `${sorted.length} ${sorted.length === 1 ? 'class' : 'classes'}`;
  return [range, count, sections ? plural(sections, 'section') : ''].filter(Boolean).join(' · ');
}

export type PillTone = 'green' | 'grey' | 'amber';

export interface LinkedStatus {
  /** Laptop and tablet line. */
  line: string;
  /** Phone line, shorter. */
  short: string;
  pill?: { label: string; tone: PillTone };
}

const LOADING: LinkedStatus = { line: 'Loading…', short: 'Loading…' };
const UNKNOWN: LinkedStatus = { line: '', short: '' };

/** Admission: "Open for 2027 · Play to Class 9" with an Open / Closed pill. */
export function admissionStatus(
  s: AdmissionSettings | null | undefined,
  pending: boolean,
): LinkedStatus {
  if (pending) return LOADING;
  if (s === undefined) return UNKNOWN;
  if (s === null) return { line: 'Not set up yet', short: 'Not set up' };
  const year = s.year ?? (Number(s.values.admission_year) || null);
  const classes = [...namedClasses(s.values.class_list)].sort((a, b) => a - b);
  const range =
    classes.length === 0
      ? ''
      : classes.length === 1
        ? shortClass(classes[0]!)
        : `${shortClass(classes[0]!)} to ${shortClass(classes[classes.length - 1]!)}`;
  const head = s.open ? `Open${year ? ` for ${year}` : ''}` : `Closed${year ? ` · ${year}` : ''}`;
  return {
    line: [head, range].filter(Boolean).join(' · '),
    short: head,
    pill: s.open ? { label: 'Open', tone: 'green' } : { label: 'Closed', tone: 'grey' },
  };
}

/** SMS: "On for attendance · 1,240 SMS left" with an On / Off pill. */
export function smsStatus(
  settings: SmsSettings | undefined,
  balance: SmsBalance | undefined,
  pending: boolean,
): LinkedStatus {
  if (pending) return LOADING;
  if (!settings) return UNKNOWN;
  const sends = settings.send_to_present || settings.send_to_absent || settings.send_to_run_awayed;
  const on = settings.is_active && sends;
  const left =
    balance && !balance.selfHosted && balance.estimatedSms !== null
      ? `${balance.estimatedSms.toLocaleString('en-US')} SMS left`
      : '';
  return {
    line: [on ? 'On for attendance' : 'Off', left].filter(Boolean).join(' · '),
    short: [on ? 'On' : 'Off', left].filter(Boolean).join(' · '),
    pill: on ? { label: 'On', tone: 'green' } : { label: 'Off', tone: 'grey' },
  };
}

const BILLING_TONE: Record<Subscription['status'], PillTone> = {
  trialing: 'amber',
  active: 'green',
  past_due: 'amber',
  suspended: 'amber',
  expired: 'grey',
  cancelled: 'grey',
};

/** Subscription: "Yearly plan · paid until 30 Jun 2027" with the status pill. */
export function billingStatus(s: Subscription | undefined, pending: boolean): LinkedStatus {
  if (pending) return LOADING;
  if (!s) return UNKNOWN;
  const until = s.access_ends_at ? formatBillingDate(s.access_ends_at) : '';
  const paid =
    until && (s.status === 'active' || s.status === 'trialing')
      ? `${s.status === 'trialing' ? 'trial until' : 'paid until'} ${until}`
      : until
        ? `ended ${until}`
        : '';
  const plan = s.plan_name || 'Yearly plan';
  return {
    line: [plan, paid].filter(Boolean).join(' · '),
    short: paid ? paid[0]!.toUpperCase() + paid.slice(1) : plan,
    pill: { label: BILLING_STATUS_LABELS[s.status], tone: BILLING_TONE[s.status] },
  };
}

/** App sign-in codes: "3 active codes for the mobile app". */
export function codesStatus(
  codes: readonly SchoolCode[] | undefined,
  pending: boolean,
): LinkedStatus {
  if (pending) return LOADING;
  if (!codes) return UNKNOWN;
  const n = codes.filter((c) => c.status === 'active').length;
  const count = n === 0 ? 'No active codes' : `${plural(n, 'active code')}`;
  return { line: `${count} for the mobile app`, short: count };
}
