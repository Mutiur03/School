import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';
import type { StudentRow } from '@/lib/api';
import {
  NO_FILTERS,
  classTotals,
  countLine,
  filterCount,
  groupLine,
  listFoot,
  listItems,
  listParams,
  pageText,
  recentDays,
  rowTag,
  sessionYears,
  shortPlace,
  studentFacts,
  telHref,
} from './model';

const row = (over: Partial<StudentRow>): StudentRow =>
  ({
    id: 1,
    enrollment_id: 10,
    login_id: '260101',
    name: 'Ayesha Rahman',
    father_name: 'Abdul Karim',
    mother_name: 'Rokeya',
    father_phone: '01711-000000',
    mother_phone: null,
    village: 'Kashipur',
    post_office: null,
    upazila: 'Sadar',
    district: null,
    religion: 'Islam',
    dob: '2012-03-04',
    roll: 1,
    class: 6,
    section: 'A',
    group: null,
    fourth_subject_id: null,
    has_stipend: false,
    available: true,
    ...over,
  }) as StudentRow;

describe('student list model', () => {
  it('counts the filters that differ from the defaults', () => {
    assert.equal(filterCount(NO_FILTERS), 0);
    assert.equal(
      filterCount({
        status: 'left',
        stipendOnly: true,
        group: 'Science',
        fourth: 'none',
        sort: 'name',
      }),
      5,
    );
  });

  it('builds request params; a section only counts with a class', () => {
    const p = listParams({
      year: 2026,
      search: '12',
      cls: null,
      section: 'A',
      filters: { ...NO_FILTERS, stipendOnly: true, fourth: 'none' },
    });
    assert.equal(p.sections, undefined);
    assert.equal(p.stipendOnly, true);
    assert.deepEqual(p.fourthSubjects, ['none']);
    assert.equal(p.sort, 'class');
    const q = listParams({ year: 2026, search: '', cls: 9, section: 'A', filters: NO_FILTERS });
    assert.deepEqual([q.levels, q.sections, q.status], [[9], ['A'], undefined]);
  });

  it('count line: whole list, one class, or a share of the total', () => {
    const meta = { total: 1076, filtered: 52, stipendCount: 214 };
    assert.deepEqual(countLine({ meta, narrowed: false, where: null }), {
      strong: '1,076 students',
      rest: ' · 214 on stipend',
    });
    assert.deepEqual(countLine({ meta, narrowed: true, where: 'Class Nine A' }), {
      strong: '52 students',
      rest: ' in Class Nine A',
    });
    assert.deepEqual(countLine({ meta, narrowed: true, where: null }), {
      strong: '52 of 1,076 students',
      rest: '',
    });
    assert.equal(countLine({ meta: undefined, narrowed: false, where: null }), null);
  });

  it('tags, short places and the group line', () => {
    assert.equal(rowTag(row({ available: false, has_stipend: true }))?.label, 'Left · TC');
    assert.equal(rowTag(row({ has_stipend: true }))?.label, 'Stipend');
    assert.equal(rowTag(row({})), null);
    assert.equal(shortPlace(9, 'A'), 'Nine A');
    assert.equal(shortPlace(0, ''), 'KG');
    const name = (id: number) => (id === 3 ? 'Biology' : null);
    assert.deepEqual(groupLine(row({ class: 9, group: 'Science', fourth_subject_id: 3 }), name), {
      text: 'Science · Biology',
      tone: 'ok',
    });
    assert.equal(groupLine(row({ class: 9, group: 'Science' }), name).tone, 'warn');
    assert.equal(groupLine(row({}), name).text, '—');
  });

  it('groups rows under class headings with the server counts', () => {
    const rows = [
      row({ id: 1, enrollment_id: 1, class: 9, section: 'A' }),
      row({ id: 2, enrollment_id: 2, class: 9, section: 'A' }),
      row({ id: 3, enrollment_id: 3, class: 9, section: 'B' }),
    ];
    const g = listItems(rows, true, [{ class: 9, section: 'A', count: 52 }]);
    assert.deepEqual(g.headerIndices, [0, 3]);
    assert.deepEqual(
      g.items
        .filter((i) => i.kind === 'header')
        .map((i) => i.kind === 'header' && [i.label, i.count]),
      [
        ['Class Nine A', '52 students'],
        ['Class Nine B', '1 student'],
      ],
    );
    assert.equal(listItems(rows, false).headerIndices.length, 0);
  });

  it('footer, page text, years and totals', () => {
    assert.equal(listFoot(60, 1076), 'Showing 60 of 1,076. More load as you scroll.');
    assert.equal(listFoot(20, 20), 'That’s everyone');
    assert.equal(listFoot(5, 5), '');
    assert.equal(pageText(2, 50, 120), '51–100 of 120 students');
    assert.deepEqual(
      sessionYears(2026).map((y) => [y.year, y.hint]),
      [
        [2027, 'Next year'],
        [2026, 'This year'],
        [2025, ''],
        [2024, ''],
        [2023, ''],
      ],
    );
    const t = classTotals([
      { class: 9, section: 'A', count: 52 },
      { class: 9, section: 'B', count: 48 },
      { class: 6, section: 'A', count: 40 },
    ]);
    assert.deepEqual([t.all, t.ofClass(9), t.ofSection(9, 'B'), t.ofClass(7)], [140, 100, 48, 0]);
  });

  it('facts follow the mockup order; seniors add group and 4th subject', () => {
    const labels = studentFacts(row({}), () => null).map((f) => f.label);
    assert.deepEqual(labels.slice(0, 3), ['Login ID', 'Date of birth', 'Father']);
    assert.ok(!labels.includes('Group'));
    const senior = studentFacts(row({ class: 9, group: 'Science', available: false }), () => null);
    assert.equal(senior.find((f) => f.label === '4th subject')?.value, 'Not set');
    assert.equal(senior.find((f) => f.label === 'Status')?.value, 'Left, TC given');
    assert.equal(senior.find((f) => f.label === 'Mother’s phone')?.value, 'Not given');
    assert.equal(telHref('01711-000000'), 'tel:01711000000');
  });
});

test('recentDays: newest first, unmarked days dropped', () => {
  const days = recentDays([
    { date: '2026-12-14', status: 'present' },
    { date: '2026-12-15', status: 'absent' },
    { date: '2026-12-13', status: 'unknown' },
    { date: '2026-12-10', status: 'run-awayed' },
  ]);
  assert.deepEqual(
    days.map((d) => [d.day, d.label]),
    [
      ['Tue 15 Dec', 'Absent'],
      ['Mon 14 Dec', 'Present'],
      ['Thu 10 Dec', 'Ran away'],
    ],
  );
});
