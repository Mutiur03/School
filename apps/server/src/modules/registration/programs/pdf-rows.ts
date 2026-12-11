import type { PdfRowHelpers } from './registration-program.js';

type Row = [string, string];

export const formatDateLong = (dateStr: string) => {
  if (!dateStr) return '';
  let d, m, y;
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(dateStr)) {
    [d, m, y] = dateStr.split('/');
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    [y, m, d] = dateStr.split('-');
  } else {
    return dateStr;
  }
  const dateObj = new Date(`${y}-${m}-${d}`);
  if (isNaN(dateObj.getTime())) return dateStr;
  return dateObj
    .toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
    .replace(/(\w+)\s(\d{4})/, '$1, $2');
};

export function sharedAddressRows(registration: any, h: PdfRowHelpers): Row[] {
  return [
    [
      'Permanent Address:',
      h.wrapBnEn(
        h.joinAddr(
          registration.permanent_village_road,
          registration.permanent_post_office,
          registration.permanent_post_code,
          registration.permanent_upazila,
          registration.permanent_district,
        ),
      ),
    ],
    [
      'Present Address:',
      h.wrapBnEn(
        h.joinAddr(
          registration.present_village_road,
          registration.present_post_office,
          registration.present_post_code,
          registration.present_upazila,
          registration.present_district,
        ),
      ),
    ],
  ];
}

export function sharedGuardianRows(registration: any, h: PdfRowHelpers): Row[] {
  return [
    [
      "Guardian's Name:",
      h.wrapBnEn(
        [
          registration.guardian_name ? `Name: ${registration.guardian_name}` : 'Not Applicable',
          registration.guardian_relation ? `Relation: ${registration.guardian_relation}` : '',
          registration.guardian_phone ? `Phone: ${registration.guardian_phone}` : '',
        ]
          .filter(Boolean)
          .join(', '),
      ),
    ],
    [
      "Guardian's Address:",
      h.wrapBnEn(
        h.joinAddr(
          registration.guardian_village_road,
          registration.guardian_post_office,
          registration.guardian_post_code,
          registration.guardian_upazila,
          registration.guardian_district,
        ) || 'Not Applicable',
      ),
    ],
  ];
}

const prevSchoolRow = (registration: any, h: PdfRowHelpers): Row => [
  'Previous School Name & Address:',
  h.wrapBnEn(
    [
      registration.prev_school_name,
      registration.prev_school_upazila,
      registration.prev_school_district,
    ]
      .filter(Boolean)
      .join(', '),
  ),
];

/** Class 6 only: how the student fared at the previous school. */
export const prevSchoolInfoRow = (registration: any, h: PdfRowHelpers): Row => [
  'Previous School Information:',
  h.wrapBnEn(
    [
      registration.section_in_prev_school ? `Section: ${registration.section_in_prev_school}` : '',
      registration.roll_in_prev_school ? `Roll: ${registration.roll_in_prev_school}` : '',
      registration.prev_school_passing_year ? `Year: ${registration.prev_school_passing_year}` : '',
    ]
      .filter(Boolean)
      .join(', '),
  ),
];

/** Class 8 and Junior Scholarship: the student's Class Six registration. */
export const classSixInfoRow = (registration: any, h: PdfRowHelpers): Row => [
  'Information of Class Six:',
  h.wrapBnEn(
    [
      registration.class6_reg_no ? `Reg No: ${registration.class6_reg_no}` : '',
      registration.class6_roll_no ? `Roll No: ${registration.class6_roll_no}` : '',
      registration.class6_reg_year ? `Reg Year: ${registration.class6_reg_year}` : '',
      registration.class6_board ? `${registration.class6_board}` : '',
    ]
      .filter(Boolean)
      .join(', '),
  ),
];

/** Classes 6 / 8 and Junior Scholarship share this layout; only `extraRow` and the nearby label differ. */
export function juniorRows(
  registration: any,
  h: PdfRowHelpers,
  extraRow: Row,
  nearbyLabelBn: string,
): Row[] {
  return [
    ['ছাত্রের নাম (বাংলায়):', h.wrapBnEn(registration.student_name_bn || '')],
    ["Student's Name:", h.wrapBnEn(registration.student_name_en.toUpperCase() || '')],
    ['Birth Registration Number:', h.wrapBnEn(registration.birth_reg_no || '')],
    [
      'Date of Birth:',
      h.wrapBnEn(
        registration.birth_date
          ? `${registration.birth_date} (${formatDateLong(registration.birth_date)})`
          : '',
      ),
    ],
    ['Email Address:', h.wrapBnEn(registration.email || 'No')],
    ['পিতার নাম:', h.wrapBnEn(registration.father_name_bn || '')],
    ["Father's Name:", h.wrapBnEn(registration.father_name_en.toUpperCase() || '')],
    ["Father's National ID Number:", h.wrapBnEn(registration.father_nid || '')],
    ['মাতার নাম:', h.wrapBnEn(registration.mother_name_bn || '')],
    ["Mother's Name:", h.wrapBnEn(registration.mother_name_en.toUpperCase() || '')],
    ["Mother's National ID Number:", h.wrapBnEn(registration.mother_nid || '')],
    [
      'Mobile Numbers:',
      h.wrapBnEn(
        [registration.father_phone || '', registration.mother_phone || '']
          .filter(Boolean)
          .join(', ') || 'No',
      ),
    ],
    ...sharedAddressRows(registration, h),
    prevSchoolRow(registration, h),
    extraRow,
    ...sharedGuardianRows(registration, h),
    [
      `বাসার নিকটবর্তী ${nearbyLabelBn} শ্রেণিতে অধ্যয়নরত ছাত্রের তথ্য:`,
      h.wrapBnEn(registration.nearby_student_info || 'Not Applicable'),
    ],
  ];
}

/** Class 9 (SSC) has its own order and JSC-based labels. */
export function class9Rows(registration: any, h: PdfRowHelpers): Row[] {
  return [
    [
      'ছাত্রের নাম (JSC/JDC/Class 8 রেজিস্ট্রেশন অনুযায়ী):',
      h.wrapBnEn(registration.student_name_bn || ''),
    ],
    ["Student's Name:", h.wrapBnEn(registration.student_name_en || '')],
    ['Birth Registration Number:', h.wrapBnEn(registration.birth_reg_no || '')],
    [
      'Date of Birth (According to JSC/JDC/Class 8):',
      h.wrapBnEn(formatDateLong(registration.birth_date || '')),
    ],
    ['Email Address:', h.wrapBnEn(registration.email || 'No')],
    [
      'Mobile Numbers:',
      h.wrapBnEn(
        [`${registration.father_phone}` || '', `${registration.mother_phone}` || '']
          .filter(Boolean)
          .join(', ') || 'No',
      ),
    ],
    [
      'পিতার নাম (JSC/JDC/Class 8 রেজিস্ট্রেশন অনুযায়ী):',
      h.wrapBnEn(registration.father_name_bn || ''),
    ],
    ["Father's Name:", h.wrapBnEn(registration.father_name_en || '')],
    ["Father's National ID Number:", h.wrapBnEn(registration.father_nid || '')],
    [
      'মাতার নাম (JSC/JDC/Class 8 রেজিস্ট্রেশন অনুযায়ী):',
      h.wrapBnEn(registration.mother_name_bn || ''),
    ],
    ["Mother's Name:", h.wrapBnEn(registration.mother_name_en || '')],
    ["Mother's National ID Number:", h.wrapBnEn(registration.mother_nid || '')],
    ...sharedGuardianRows(registration, h),
    ...sharedAddressRows(registration, h),
    prevSchoolRow(registration, h),
    [
      'Information of JSC/JDC/Class 8:',
      h.wrapBnEn(
        [
          registration.jsc_reg_no ? `Reg No: ${registration.jsc_reg_no}` : '',
          registration.jsc_roll_no ? `Roll No: ${registration.jsc_roll_no}` : '',
          registration.jsc_passing_year ? `${registration.jsc_passing_year}` : '',
          registration.jsc_board ? `${registration.jsc_board}` : '',
        ]
          .filter(Boolean)
          .join(', '),
      ),
    ],
    [
      'Main and 4th Subject:',
      h.wrapBnEn(
        [
          registration.group_class_nine || '',
          registration.main_subject ? `, ${registration.main_subject}` : '',
          registration.fourth_subject ? `, 4th: ${registration.fourth_subject}` : '',
        ]
          .map((s) => s.trim())
          .filter(Boolean)
          .join(' '),
      ),
    ],
    [
      'বাসার নিকটবর্তী নবম শ্রেণিতে অধ্যয়নরত ছাত্রের তথ্য:',
      h.wrapBnEn(registration.nearby_nine_student_info || ''),
    ],
  ];
}
