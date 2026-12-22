import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classText, contactLine, listSummary, rangeText, savedDay, savedTime } from './forms/model';
import type { AdmissionResultRow, GalleryGroup, SyllabusRow } from '@/lib/api';
import {
  addressOf,
  admissionSections,
  formatDateLong,
  formatIncome,
  formatQuota,
  parseClassList,
  registrationSections,
} from './admission-model';
import {
  admissionClasses,
  toggleClassList,
  admissionResultRows,
  certificateSummary,
  fieldLabel,
  fileNameOf,
  gallerySummary,
  keepExisting,
  regYearOptions,
  resultYearOptions,
  syllabusSummary,
  syllabusRows,
  syllabusTable,
  syllabusYears,
  toggleAll,
  dateTimeOf,
  wrapIndex,
} from './model';
import {
  admissionWarning,
  classGap,
  classmatesText,
  idsText,
  nameLines,
  rollCount,
  rollList,
  rollsWarning,
  serialText,
} from './forms/settings-model';
import { regFormValues, regSettingsFormSchema } from './registration-model';

const syl = (id: number, cls: number, year: number): SyllabusRow => ({
  id,
  class: cls,
  year,
  viewKey: `s/${id}.pdf`,
  downloadKey: `s/${id}.pdf`,
  at: '',
});
const res = (id: number, cls: string, year: number, lists: number): AdmissionResultRow => ({
  id,
  class_name: cls,
  admission_year: year,
  merit_list: lists > 0 ? 'm' : null,
  waiting_list_1: lists > 1 ? 'w1' : null,
  waiting_list_2: lists > 2 ? 'w2' : null,
  created_at: '',
});

const SIX_TO_TEN = [6, 7, 8, 9, 10];

describe('site documents model', () => {
  it('one syllabus row per school class for the year', () => {
    const rows = [syl(1, 6, 2026), syl(2, 9, 2026), syl(3, 6, 2025)];
    assert.deepEqual(
      syllabusTable(rows, 2026, SIX_TO_TEN).map((r) => [r.cls, r.row?.id ?? null]),
      [
        [6, 1],
        [7, null],
        [8, null],
        [9, 2],
        [10, null],
      ],
    );
    assert.equal(syllabusSummary(rows, 2026, SIX_TO_TEN), '2 of 5 classes uploaded for 2026');
    assert.deepEqual(syllabusYears([syl(4, 6, 2020)], 2026), [2027, 2026, 2025, 2020]);
  });

  it('lists every file of a class and classes outside the school list', () => {
    const rows = [syl(1, 6, 2026), syl(2, 6, 2026), syl(3, 11, 2026), syl(4, 7, 2025)];
    assert.deepEqual(
      syllabusRows(rows, 2026, SIX_TO_TEN).map((r) => [r.cls, r.row?.id ?? null]),
      [
        [6, 1],
        [6, 2],
        [7, null],
        [8, null],
        [9, null],
        [10, null],
        [11, 3],
      ],
    );
  });

  it('file names drop the upload timestamp', () => {
    assert.equal(fileNameOf('schools/7/syllabus/1712345678901-class%206.pdf'), 'class 6.pdf');
    assert.equal(fileNameOf('https://cdn.test/a/b/routine.pdf?x=1'), 'routine.pdf');
  });
});

describe('certificates model', () => {
  it('summary hides zero pending and shows "N of M" when filtered', () => {
    const meta = {
      total: 3,
      page: 1,
      totalPages: 1,
      totalAll: 10,
      editedCount: 2,
      pendingCount: 0,
      exams: [],
      years: [],
    };
    assert.equal(certificateSummary(meta, true), '3 of 10 certificates · 2 edited');
    assert.equal(
      certificateSummary({ ...meta, pendingCount: 4 }, false),
      '10 certificates · 4 pending · 2 edited',
    );
  });
  it('field labels', () => {
    assert.equal(fieldLabel('father_name_bn'), 'Father name (BN)');
    assert.equal(fieldLabel('address_post_code'), 'Post code');
    assert.equal(fieldLabel('dob'), 'Date of birth');
    assert.equal(fieldLabel('birth_reg_no'), 'Birth registration no.');
  });
});

describe('admission model', () => {
  it('labels quota and income, formats dates without timezone shifts', () => {
    assert.equal(formatQuota(' FF '), 'মুক্তিযোদ্ধার সন্তান (FF)');
    assert.equal(formatQuota('Other'), 'Other');
    assert.equal(formatIncome('50000_100000'), '50,000 - 100,000');
    assert.equal(formatIncome('1000000_x'), '1,000,000 x');
    assert.equal(formatDateLong('05/12/2015'), '5 December 2015');
    assert.equal(formatDateLong('2015-01-31T18:00:00Z'), '31 January 2015');
    assert.equal(formatDateLong('soon'), 'soon');
  });
  it('class list: comma list or first column per line', () => {
    assert.deepEqual(parseClassList('Six, Seven;Eight'), ['Six', 'Seven', 'Eight']);
    assert.deepEqual(parseClassList('Six, 120\nSeven, 80\n'), ['Six', 'Seven']);
    assert.deepEqual(parseClassList(''), []);
  });
  it('address and guardian fallback', () => {
    const f = {
      present_village_road: 'Rd 1',
      present_post_office: 'PO',
      present_post_code: '1200',
      present_district: 'Dhaka',
    };
    assert.equal(addressOf(f, 'present'), 'Rd 1, PO-1200, Dhaka');
    const sections = admissionSections(f);
    assert.deepEqual(
      sections.map(([t]) => t),
      ['Admission', 'Student', 'Parents', 'Address and school'],
    );
    assert.deepEqual(sections[2]![1].at(-1), ['Guardian', 'Parents']);
    const own = admissionSections({
      ...f,
      admission_class: 'Six',
      list_type: 'Merit list',
      serial_no: '42',
      permanent_village_road: 'Rd 1',
      permanent_post_office: 'PO',
      permanent_post_code: '1200',
      permanent_district: 'Dhaka',
      section_in_prev_school: 'B',
      roll_in_prev_school: '12',
      prev_school_passing_year: '2026',
      guardian_name: 'Karim',
      guardian_relation: 'Uncle',
    });
    const row = (group: number, label: string) => own[group]![1].find(([l]) => l === label)?.[1];
    assert.equal(row(0, 'Class'), 'Class Six');
    assert.equal(row(0, 'List, serial'), 'Merit list, 42');
    assert.equal(row(2, 'Guardian'), 'Karim, Uncle');
    assert.equal(row(3, 'Present'), 'Same');
    assert.equal(row(3, 'Section, roll'), 'B, 12 (2026)');
  });
  it('list lines: counts, page range, saved time and the parent to call', () => {
    const total = (n: number) => `${n} forms for 2027`;
    assert.equal(
      listSummary({ approved: 205, pending: 9 }, false, 'form', total),
      '214 forms for 2027. 9 are not confirmed yet.',
    );
    assert.equal(
      listSummary({ approved: 0, pending: 1 }, true, 'form', total),
      '1 form found. 1 is not confirmed yet.',
    );
    assert.equal(listSummary({ approved: 0, pending: 0 }, true, 'form', total), '0 forms found.');
    assert.equal(rangeText(5, 50, 214), '201 to 214 of 214');
    const now = new Date(2026, 11, 22);
    assert.equal(savedTime(new Date(2026, 11, 20, 9, 5).toISOString(), now), '20 Dec, 09:05');
    assert.equal(savedDay(new Date(2025, 0, 2).toISOString(), now), '2 Jan 2025');
    assert.equal(savedDay('', now), '–');
    assert.equal(classText('৬'), 'Class Six');
    assert.equal(classText('Hifz'), 'Hifz');
    assert.equal(
      contactLine({ mother_name_en: 'Rehana', mother_phone: '018', father_phone: '017' }),
      'Rehana, mother: 018',
    );
    assert.equal(contactLine({ father_phone: '017' }), 'Father: 017');
    assert.equal(contactLine({}), null);
  });
  it('admission classes come from the class list, in school order', () => {
    const school = [-2, 0, 6, 7, 8, 9, 10];
    assert.deepEqual(admissionClasses('Seven, ৬, KG, Sixteen', school), [0, 6, 7]);
    assert.deepEqual(admissionClasses('Class Eleven', school), school);
    assert.deepEqual(admissionClasses('', school), school);
  });
  it('ticking a class writes the list back in school order, dropping unknown names', () => {
    const school = [0, 6, 7, 8];
    assert.equal(toggleClassList('', school, 7, true), 'Seven');
    assert.equal(toggleClassList('Seven', school, 6, true), 'Six, Seven');
    assert.equal(toggleClassList('৬, Seven, Sixteen', school, 7, false), 'Six');
    assert.equal(toggleClassList('Six', school, 6, false), '');
  });

  it('result rows: one per record, empty classes still listed', () => {
    const rows = [
      res(1, '6', 2026, 3),
      res(2, '6', 2026, 1),
      res(3, '8', 2025, 1),
      res(4, '5', 2026, 0),
    ];
    const classes = ['6', '7', '8', '9'];
    assert.deepEqual(
      admissionResultRows(rows, 2026, classes).map((r) => [r.cls, r.result?.id ?? null]),
      [
        ['6', 1],
        ['6', 2],
        ['7', null],
        ['8', null],
        ['9', null],
        ['5', 4],
      ],
    );
    assert.deepEqual(resultYearOptions(rows, 2026, 2030), [2030, 2026, 2025, 2024]);
  });
});

describe('settings lines', () => {
  it('admission: IDs, serials and what a class still lacks', () => {
    assert.equal(idsText('A1, A2,, A3'), '3 IDs');
    assert.equal(idsText(''), 'Any ID');
    assert.equal(serialText('1–120'), '1 to 120');
    assert.equal(serialText('1-20, 35'), '1-20, 35');
    assert.equal(classGap(undefined), 'lists');
    assert.equal(classGap({ list_type: 'Merit list' }), 'serials');
    assert.equal(classGap({ list_type: 'Merit list', serial_no: '1-9' }), null);
    const six = { name: 'Class Six', gap: null };
    const eight = { name: 'Class Eight', gap: 'lists' as const };
    assert.equal(admissionWarning([six], false), null);
    assert.equal(
      admissionWarning([six, eight], false),
      'Class Eight has no list yet, so its students can’t finish the form. Add it below before you open admission.',
    );
    assert.equal(
      admissionWarning([eight, { name: 'Class Nine', gap: 'serials' }], true),
      'Class Eight has no list, Class Nine has no serial numbers yet, so their students can’t finish the form.',
    );
  });
  it('registration: rolls, missing sections and names one per line', () => {
    assert.equal(rollCount('01-45'), 45);
    assert.equal(rollCount(''), 0);
    assert.equal(rollCount('01-39,41-51,53-57'), 55);
    assert.equal(rollCount('1-3, 7, 2'), 4); // repeats count once
    assert.equal(rollCount('1–3'), 3); // a long dash is a hyphen, as on the website
    assert.equal(rollList('50-01'), null);
    assert.equal(rollList('1-3,abc'), null);
    const a = { section: 'A', rolls: '01-50' };
    const c = { section: 'C', rolls: '' };
    assert.equal(rollsWarning([a], false), null);
    assert.equal(
      rollsWarning([a, c], true),
      'Section C has no rolls, so its students can’t register.',
    );
    assert.match(rollsWarning([c], false)!, /^There are no rolls yet/);
    assert.deepEqual(nameLines('করিম, রহিম\nসালমা\n'), ['করিম', 'রহিম', 'সালমা']);
    const saved = { classmates_source: 'custom', classmates: 'করিম, রহিম' } as never;
    assert.equal(regFormValues(saved, '2026', []).classmates, 'করিম\nরহিম');
    assert.equal(
      classmatesText({ classmates_source: 'custom', classmates: 'করিম\nরহিম' }, 'Class 9'),
      '2 names of your own',
    );
  });
});

describe('registration model', () => {
  it('variant-specific education rows', () => {
    const f = {
      group_class_nine: 'Science',
      class6_board: 'Dhaka',
      prev_school_passing_year: '2025',
    };
    const labels = (v: Parameters<typeof registrationSections>[0], group: string) =>
      registrationSections(v, f)
        .find(([t]) => t === group)![1]
        .map(([l]) => l);
    assert.ok(labels('class-9', 'Subjects and Class 8').includes('Group'));
    assert.ok(labels('class-8', 'Class 6 registration').includes('Board'));
    assert.ok(labels('junior-scholarship', 'Class 6 registration').includes('Board'));
    assert.ok(labels('class-6', 'Last school').includes('Section, roll'));
    const student = registrationSections('class-6', {}).find(([t]) => t === 'Student')![1];
    assert.deepEqual(
      student.find(([l]) => l === 'Scout'),
      ['Scout', 'No'],
    );
  });
  it('year options and form validation', () => {
    assert.deepEqual(
      regYearOptions(2026, ['2019', '', null]),
      [2026, 2025, 2024, 2023, 2022, 2021, 2019],
    );
    assert.equal(regYearOptions(2026, [], true)[0], 2027);
    const v = regFormValues(undefined, '2026', []);
    assert.deepEqual(v.sections, [{ section: '', rolls: '', instruction: '' }]);
    assert.equal(regSettingsFormSchema.safeParse(v).success, true);
    assert.equal(regSettingsFormSchema.safeParse({ ...v, year: '26' }).success, false);
    const bad = { ...v, sections: [{ section: 'A', rolls: '1 to 50', instruction: '' }] };
    assert.equal(regSettingsFormSchema.safeParse(bad).success, false);
    // One row per class section; saved values matched case-insensitively, stale keys dropped.
    const saved = {
      sections: { a: { rolls: '01-50', instruction: 'i' }, Z: { rolls: '9', instruction: '' } },
    };
    assert.deepEqual(regFormValues(saved as never, '2026', ['A', 'B']).sections, [
      { section: 'A', rolls: '01-50', instruction: 'i' },
      { section: 'B', rolls: '', instruction: '' },
    ]);
  });
});

describe('gallery model', () => {
  const groups: GalleryGroup[] = [
    { id: 'event:A', kind: 'event', title: 'A', refId: 1, images: [{ id: 1 }, { id: 2 }] as never },
    { id: 'category:B', kind: 'category', title: 'B', refId: 2, images: [{ id: 3 }] as never },
  ];
  it('summaries per mode', () => {
    assert.equal(gallerySummary(groups, 'approved'), '3 photos · 1 event · 1 category');
    assert.equal(gallerySummary(groups, 'pending'), '3 photos waiting for review · 2 albums');
    assert.equal(gallerySummary([], 'rejected'), '0 photos rejected · 0 albums');
  });
  it('select-all toggles and pruning after a refetch', () => {
    const on = toggleAll(new Set([1]), [1, 2]);
    assert.deepEqual([...on].sort(), [1, 2]);
    assert.deepEqual([...toggleAll(on, [1, 2])], []);
    assert.deepEqual([...keepExisting(new Set([2, 99]), groups)], [2]);
  });
});

describe('gallery viewer helpers', () => {
  it('wraps previous/next at both ends', () => {
    assert.equal(wrapIndex(0, -1, 5), 4);
    assert.equal(wrapIndex(4, 1, 5), 0);
    assert.equal(wrapIndex(2, 1, 5), 3);
    assert.equal(wrapIndex(0, 1, 0), 0);
  });
  it('formats a timestamp with the time, and dashes for empty', () => {
    assert.match(dateTimeOf('2026-04-15T09:05:00'), /^15 Apr 2026, 09:05$/);
    assert.equal(dateTimeOf(null), '—');
  });
});
