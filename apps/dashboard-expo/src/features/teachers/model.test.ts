import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Level, TeacherRow } from '@/lib/api';
import {
  NO_TEACHER_FILTERS,
  attentionText,
  cardSub,
  classChoices,
  countLine,
  designationCounts,
  initials,
  listFoot,
  matchesQuery,
  noMatchText,
  rowAria,
  rowSub,
  showCounts,
  signatureNote,
  takeOverText,
  teacherFacts,
  teacherFilterCount,
  teacherItems,
  teacherListItems,
  visibleTeachers,
} from './model';
import { cellProblem, fixPhone, parseTeacherSheet, rowsToFix, takenProblems } from './import';

const T = (id: number, name: string, designation: string | null, o: Partial<TeacherRow> = {}) =>
  ({
    id,
    name,
    email: `${name.toLowerCase().replace(/\W+/g, '.')}@gmail.com`,
    phone: `0171234${String(id).padStart(4, '0')}`,
    designation,
    address: 'Kashipur, Kaliganj',
    image: null,
    signature: 'sig.png',
    created_at: `2020-0${(id % 9) + 1}-01T00:00:00Z`,
    ...o,
  }) as TeacherRow;

const L = (id: number, cls: number, section: string, teacher: number | null, year = 2026) =>
  ({
    id,
    class_name: cls,
    section,
    year,
    teacher_id: teacher,
    teacher_name: 'x',
    teacher_available: true,
  }) as Level;

const rows = [
  T(1, 'Md. Abdul Mannan', 'Headmaster'),
  T(2, 'Rafiqul Islam', 'Senior Teacher'),
  T(3, 'Nasima Akter', 'Senior Teacher', { signature: null }),
  T(4, 'Habibur Rahman', 'Assistant Teacher', { signature: null }),
  T(5, 'Tanvir Ahmed', 'Computer Instructor'),
];
const levels = [L(10, 10, 'A', 2), L(11, 10, 'B', 3), L(12, 9, 'A', 2, 2025)];
const items = teacherItems(rows, levels, 2026);

describe('teacher list model', () => {
  it('makes initials without the Md. title', () => {
    assert.equal(initials('Md. Abdul Mannan'), 'AM');
    assert.equal(initials('Rafiqul Islam'), 'RI');
    assert.equal(initials('Nusrat Jahan Mitu'), 'NM');
    assert.equal(initials('Rina'), 'R');
  });

  it('finds this year’s class teacher posts only', () => {
    assert.equal(items[1]!.place, 'Ten A');
    assert.equal(items[2]!.place, 'Ten B');
    assert.equal(items[0]!.place, null);
  });

  it('counts the chips and the attention line', () => {
    assert.deepEqual(showCounts(items), { all: 5, class: 2, notclass: 3, nosig: 2, classNoSig: 1 });
    assert.equal(
      attentionText(3),
      '3 class teachers have no signature. Their marksheets print without one.',
    );
    assert.equal(attentionText(1, true), '1 class teacher has no signature');
  });

  it('sorts by designation, Headmaster first, others after the fixed ones', () => {
    const list = visibleTeachers(items, { show: 'all', filters: NO_TEACHER_FILTERS, query: '' });
    assert.deepEqual(
      list.map((i) => i.t.id),
      [1, 2, 3, 4, 5],
    );
    const { items: li, headerIndices } = teacherListItems(list, true);
    assert.deepEqual(headerIndices, [0, 2, 5, 7]);
    assert.deepEqual(li[2], {
      kind: 'header',
      key: 'h-Senior Teacher',
      label: 'Senior Teacher',
      count: '2',
    });
    assert.equal(teacherListItems(list, false).headerIndices.length, 0);
    assert.deepEqual(
      designationCounts(items).map((d) => d.value),
      ['Headmaster', 'Senior Teacher', 'Assistant Teacher', 'Computer Instructor'],
    );
  });

  it('sorts by name without the title and by newest', () => {
    const byName = visibleTeachers(items, {
      show: 'all',
      filters: { des: null, sort: 'name' },
      query: '',
    });
    assert.equal(byName[0]!.t.name, 'Md. Abdul Mannan');
    assert.equal(byName[1]!.t.name, 'Habibur Rahman');
    const newest = visibleTeachers(items, {
      show: 'all',
      filters: { des: null, sort: 'new' },
      query: '',
    });
    assert.equal(newest[0]!.t.id, 5);
    assert.equal(teacherFilterCount({ des: 'Headmaster', sort: 'new' }), 2);
    assert.equal(teacherFilterCount(NO_TEACHER_FILTERS), 0);
  });

  it('filters by chip and designation', () => {
    const f = NO_TEACHER_FILTERS;
    const ids = (show: 'class' | 'notclass' | 'nosig') =>
      visibleTeachers(items, { show, filters: f, query: '' }).map((i) => i.t.id);
    assert.deepEqual(ids('class'), [2, 3]);
    assert.deepEqual(ids('notclass'), [1, 4, 5]);
    assert.deepEqual(ids('nosig'), [3, 4]);
    const senior = visibleTeachers(items, {
      show: 'all',
      filters: { des: 'Senior Teacher', sort: 'des' },
      query: '',
    });
    assert.equal(senior.length, 2);
  });

  it('searches name and email always, the phone from 4 digits', () => {
    assert.ok(matchesQuery(rows[1]!, 'rafiq'));
    assert.ok(matchesQuery(rows[1]!, 'rafiqul.islam@'));
    assert.ok(matchesQuery(rows[1]!, '0002'));
    assert.ok(!matchesQuery(rows[1]!, '002'));
    assert.ok(matchesQuery(rows[1]!, '01712-340002'));
  });

  it('words the rows, count line and foot', () => {
    assert.equal(rowSub(items[1]!, true), 'Class teacher · Ten A · 01712-340002');
    assert.equal(rowSub(items[0]!, false), '01712-340001 · Headmaster');
    assert.equal(cardSub(items[1]!), 'Class teacher · Ten A');
    assert.equal(cardSub(items[0]!, false), 'Not class teacher · Headmaster');
    assert.equal(
      rowAria(items[2]!),
      'Nasima Akter, Senior Teacher, class teacher of Ten B, no signature',
    );
    assert.deepEqual(
      countLine({ shown: 5, query: '', narrowed: false, classTeachers: 2, year: 2026 }),
      { strong: '5 teachers', rest: ' · 2 class teachers in 2026' },
    );
    assert.deepEqual(
      countLine({ shown: 1, query: 'rah ', narrowed: false, classTeachers: 2, year: 2026 }),
      { strong: '1 teacher', rest: ' match “rah”' },
    );
    assert.equal(listFoot(5, false), '5 teachers in all. Removed teachers are not listed.');
    assert.equal(listFoot(2, true), '2 teachers shown. Removed teachers are not listed.');
    assert.equal(
      noMatchText({ query: 'Sabina', show: 'class', des: null }).text,
      'You are looking at class teachers only. Search all teachers, or check the spelling.',
    );
    assert.equal(noMatchText({ query: '', show: 'all', des: null }).title, 'No teachers here');
  });

  it('lists the facts and the signature note', () => {
    const f = teacherFacts(items[1]!, 2026);
    assert.deepEqual(
      f.map((x) => x.label),
      ['Phone', 'Email', 'Class teacher', 'Address', 'Added'],
    );
    assert.equal(f[2]!.value, 'Ten A, 2026');
    assert.equal(f[4]!.value, 'Mar 2020');
    assert.equal(teacherFacts(items[0]!, 2026)[2]!.value, 'Not this year');
    assert.equal(signatureNote(items[1]!), 'Printed on Ten A marksheets.');
    assert.equal(
      signatureNote(items[2]!),
      'Ten B marksheets print without a signature until one is added.',
    );
    assert.equal(signatureNote(items[3]!), 'Add one before they become a class teacher.');
  });

  it('builds the class pick in groups with the current teachers', () => {
    const names = new Map(rows.map((r) => [r.id, r.name]));
    const groups = classChoices(
      [1, 5, 9, 10],
      (c) => (c >= 9 ? ['A', 'B'] : []),
      levels,
      2026,
      names,
    );
    assert.deepEqual(
      groups.map((g) => g.label),
      ['One to Five', 'Nine to Ten'],
    );
    const tenA = groups[1]!.choices.find((c) => c.label === 'Ten A')!;
    assert.deepEqual(tenA.teacher, { id: 2, name: 'Rafiqul Islam' });
    assert.equal(tenA.levelId, 10);
    const nineA = groups[1]!.choices.find((c) => c.label === 'Nine A')!;
    assert.equal(nineA.teacher, null);
    assert.equal(groups[0]!.choices[0]!.label, 'One');
    assert.equal(
      takeOverText(tenA, 'Habibur Rahman'),
      'Rafiqul Islam stops being class teacher of Ten A. Habibur Rahman takes over.',
    );
    assert.equal(
      takeOverText(nineA, 'Habibur Rahman'),
      'Nine A has no class teacher now. Habibur Rahman becomes its class teacher.',
    );
  });
});

describe('teacher import', () => {
  const head = ['Name', 'Designation', 'Phone', 'Email', 'Address'];
  it('reads rows, fixes phones that lost their 0, and lower-cases emails', () => {
    const r = parseTeacherSheet([
      head,
      ['Sabina Yasmin', 'Assistant Teacher', '1715234567', 'Sabina@Gmail.com', 'Kashipur'],
      ['', '', '', '', ''],
    ]);
    assert.deepEqual(r.problems, []);
    assert.equal(r.rows[0]!.input.phone, '01715234567');
    assert.equal(r.rows[0]!.input.email, 'sabina@gmail.com');
    assert.equal(fixPhone('0171-523-4567'), '01715234567');
  });

  it('words each problem by row and column, and catches emails used twice', () => {
    const r = parseTeacherSheet([
      head,
      ['', 'Assistant Teacher', '01715234567', 'a@gmail.com', 'Kashipur'],
      ['Arif', 'Assistant Teacher', '0171523456', 'b@gmail.com', 'Kashipur'],
      ['Mitu', 'Assistant Teacher', '01715234567', 'b@gmail.com', 'Kashipur'],
    ]);
    assert.deepEqual(r.problems, [
      { row: 2, col: 'Name', text: 'Empty. Every row needs a name.' },
      { row: 3, col: 'Phone', text: 'Has 10 digits. Phone numbers need 11, starting with 01.' },
      {
        row: 4,
        col: 'Email',
        text: 'b@gmail.com is also on row 3. Each teacher needs their own email.',
      },
    ]);
    assert.equal(rowsToFix(r.problems), '3 rows need fixing');
  });

  it('names missing columns', () => {
    const r = parseTeacherSheet([
      ['Name', 'Phone', 'Address'],
      ['A', '1', '2'],
    ]);
    assert.equal(
      r.problems[0]!.text,
      'The sheet has no Designation, Email columns. Use the Excel template.',
    );
  });

  it('flags emails the school already uses', () => {
    const p = takenProblems(
      [
        {
          row: 4,
          input: { name: 'A', designation: 'X', phone: '0', email: 's@x.com', address: 'Y' },
        },
        {
          row: 5,
          input: { name: 'B', designation: 'X', phone: '0', email: 'r@x.com', address: 'Y' },
        },
        {
          row: 6,
          input: { name: 'C', designation: 'X', phone: '0', email: 'o@x.com', address: 'Y' },
        },
      ],
      [
        { email: 's@x.com', name: 'Shahana Parvin', removed: false },
        { email: 'r@x.com', name: 'Rina', removed: true },
        { email: 'o@x.com', name: '', removed: false },
      ],
    );
    assert.equal(p[0]!.text, 's@x.com is already Shahana Parvin’s sign-in email.');
    assert.equal(
      p[1]!.text,
      'r@x.com still belongs to Rina, a removed teacher. Use another email.',
    );
    assert.equal(p[2]!.text, 'o@x.com is already used by another account. Use another email.');
    assert.equal(
      cellProblem('email', 'abc', 'x'),
      'abc is not an email address, like name@gmail.com.',
    );
  });
});
