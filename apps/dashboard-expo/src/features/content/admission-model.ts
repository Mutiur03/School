/** Pure helpers for the admission and registration screens. */
import { classText } from './forms/model';

const QUOTA_LABELS: Record<string, string> = {
  '(GEN)': 'সাধারণ (GEN)',
  '(DIS)': 'বিশেষ চাহিদা সম্পন্ন ছাত্র (DIS)',
  '(FF)': 'মুক্তিযোদ্ধার সন্তান (FF)',
  '(GOV)': 'সরকারী প্রাথমিক বিদ্যালয়ের ছাত্র (GOV)',
  '(ME)': 'শিক্ষা মন্ত্রণালয়ের কর্মকর্তা-কর্মচারী (ME)',
  '(SIB)': 'সহোদর ভাই (SIB)',
  '(TWN)': 'যমজ (TWN)',
  '(Mutual Transfer)': 'পারস্পরিক বদলি (Mutual Transfer)',
  '(Govt. Transfer)': 'সরকারি বদলি (Govt. Transfer)',
};

export function formatQuota(q?: string): string | null {
  if (!q) return null;
  const n = q.replace(/\s+/g, ' ').trim();
  return QUOTA_LABELS[n] ?? QUOTA_LABELS[`(${n.replace(/[()]/g, '').trim()})`] ?? n;
}

const INCOME_LABELS: Record<string, string> = {
  below_50000: '0 - 50,000',
  '50000_100000': '50,000 - 100,000',
  '100001_200000': '100,001 - 200,000',
  '200001_500000': '200,001 - 500,000',
  above_500000: 'Above 500,000',
};

export function formatIncome(p?: string): string | null {
  if (!p) return null;
  const key = p.trim();
  return INCOME_LABELS[key] ?? key.replace(/_/g, ' ').replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1,');
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "12/05/2015" or "2015-05-12" → "12 May 2015"; anything else as-is. Timezone-safe. */
export function formatDateLong(s?: string): string | null {
  if (!s) return null;
  let d: string, m: string, y: string;
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) [d, m, y] = s.split('/') as [string, string, string];
  else if (/^\d{4}-\d{2}-\d{2}/.test(s))
    [y, m, d] = s.slice(0, 10).split('-') as [string, string, string];
  else return s;
  const month = MONTHS[Number(m) - 1];
  return month && Number(d) >= 1 && Number(d) <= 31 ? `${Number(d)} ${month} ${y}` : s;
}

/** Class list from the settings: a comma list, or one class per line (first column). */
export function parseClassList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const rows = raw
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean);
  const split = (r: string) =>
    r
      .split(/[,;]+/)
      .map((x) => x.trim())
      .filter(Boolean);
  return rows.length === 1 ? split(rows[0]!) : rows.map((r) => split(r)[0]!).filter(Boolean);
}

export const joinParts = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(', ') || null;

export function addressOf(f: Record<string, string>, prefix: 'present' | 'permanent' | 'guardian') {
  const get = (k: string) => f[`${prefix}_${k}`];
  const post = [get('post_office'), get('post_code')].filter(Boolean).join('-');
  return joinParts(get('village_road'), post, get('upazila'), get('district'));
}

export type DetailSection = readonly [
  string,
  readonly (readonly [string, string | null | undefined])[],
];

type DetailRow = readonly [string, string | null | undefined];

const both = (a?: string, b?: string) => (a && b && a.trim() === b.trim() ? a : joinParts(a, b));

const nameRows = (f: Record<string, string>): DetailRow[] => [
  ['Name', both(f.student_name_en, f.student_name_bn)],
  ['Nickname', f.student_nick_name_bn],
  ['Born', formatDateLong(f.birth_date)],
  ['Birth reg. no', f.birth_reg_no],
];

function parentRows(f: Record<string, string>): DetailRow[] {
  const guardian = !!(f.guardian_name || f.guardian_phone);
  return [
    ['Father', both(f.father_name_en, f.father_name_bn)],
    ['Mobile', f.father_phone],
    ['NID', f.father_nid],
    ['Work', f.father_profession],
    ['Mother', both(f.mother_name_en, f.mother_name_bn)],
    ['Mobile', f.mother_phone],
    ['NID', f.mother_nid],
    ['Work', f.mother_profession],
    ['Yearly income', formatIncome(f.parent_income)],
    ...(guardian
      ? ([
          ['Guardian', joinParts(f.guardian_name, f.guardian_relation)],
          ['Mobile', f.guardian_phone],
          ['NID', f.guardian_nid],
          ['Lives at', addressOf(f, 'guardian')],
        ] as DetailRow[])
      : [['Guardian', 'Parents'] as DetailRow]),
  ];
}

function addressRows(f: Record<string, string>): DetailRow[] {
  const permanent = addressOf(f, 'permanent');
  const present = addressOf(f, 'present');
  return [
    ['Permanent', permanent],
    ['Present', permanent && present === permanent ? 'Same' : present],
  ];
}

const schoolRows = (f: Record<string, string>): DetailRow[] => [
  ['School', f.prev_school_name],
  ['School in', joinParts(f.prev_school_upazila, f.prev_school_district)],
];

/** "B, 12 (2026)": section and roll in the last school, with the year passed. */
function lastClass(f: Record<string, string>): string | null {
  const place = joinParts(f.section_in_prev_school, f.roll_in_prev_school);
  const year = f.prev_school_passing_year;
  return place && year ? `${place} (${year})` : (place ?? year ?? null);
}

/** One admission form, in the four groups of its dialog. Empty rows are left out there. */
export function admissionSections(f: Record<string, string>): DetailSection[] {
  return [
    [
      'Admission',
      [
        ['Class', classText(f.admission_class)],
        ['List, serial', joinParts(f.list_type, f.serial_no)],
        ['User ID', f.admission_user_id],
        ['Quota', formatQuota(f.qouta)],
      ],
    ],
    [
      'Student',
      [
        ...nameRows(f),
        ['Registration no', f.registration_no],
        ['Religion', f.religion],
        ['Blood group', f.blood_group],
        ['Email', f.email],
        ['WhatsApp', f.whatsapp_number],
      ],
    ],
    ['Parents', parentRows(f)],
    ['Address and school', [...addressRows(f), ...schoolRows(f), ['Section, roll', lastClass(f)]]],
  ];
}

export type RegProgram = 'class-6' | 'class-8' | 'class-9' | 'junior-scholarship';

/** One registration, in the groups of its dialog, per program. */
export function registrationSections(
  variant: RegProgram,
  f: Record<string, string>,
): DetailSection[] {
  const nine = variant === 'class-9';
  const student: DetailRow[] = [
    ...nameRows(f),
    ['Religion', f.religion],
    ['Blood group', f.blood_group],
    ...(nine ? [] : [['Scout', f.scout_status || 'No'] as DetailRow]),
    ['Email', f.email],
  ];
  const nearby: DetailRow = [
    'Nearby student',
    (nine ? f.nearby_nine_student_info : f.nearby_student_info) || 'None',
  ];
  const studies: DetailSection =
    variant === 'class-6'
      ? ['Last school', [...schoolRows(f), ['Section, roll', lastClass(f)]]]
      : nine
        ? [
            'Subjects and Class 8',
            [
              ['Group', f.group_class_nine],
              ['Main subject', f.main_subject],
              ['4th subject', f.fourth_subject],
              ['JSC reg., roll', joinParts(f.jsc_reg_no, f.jsc_roll_no)],
              ['JSC year', f.jsc_passing_year],
            ],
          ]
        : [
            'Class 6 registration',
            [
              ['Reg. no', f.class6_reg_no],
              ['ID or roll', f.class6_roll_no],
              ['Board', f.class6_board],
              ['Year', f.class6_reg_year],
            ],
          ];
  return [
    ['Student', student],
    ['Parents', parentRows(f)],
    studies,
    ['Address', [...addressRows(f), ...(variant === 'class-6' ? [] : schoolRows(f)), nearby]],
  ];
}
