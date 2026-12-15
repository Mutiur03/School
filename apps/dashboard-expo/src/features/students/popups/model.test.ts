import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  duplicateRolls,
  friendlyError,
  fixBanner,
  fourthPreview,
  groupNumbers,
  importWhere,
  nextFreeRoll,
  noSubjectsText,
  passwordFromSheet,
  passwordsFileName,
  problemLine,
  rollHint,
  rollTaken,
  rowProblems,
  setLabel,
  subjectHint,
} from './model';

describe('student form', () => {
  it('banner counts fields and fits add or edit', () => {
    assert.equal(fixBanner(0, true), null);
    assert.equal(fixBanner(1, true), 'Fix one field to add the student. It’s marked in red.');
    assert.equal(fixBanner(4, false), 'Fix 4 fields to save. They’re marked in red.');
  });
  it('roll hints', () => {
    assert.equal(nextFreeRoll(null), 1);
    assert.equal(nextFreeRoll(40), 41);
    assert.equal(rollHint('Class Ten A', 41), 'Next free roll in Class Ten A: 41');
    assert.equal(
      rollTaken(12, 'Class Ten A', 'Nusrat Jahan', 41),
      'Roll 12 in Class Ten A is Nusrat Jahan. Next free roll: 41.',
    );
  });
});

describe('import', () => {
  it('splits row messages into one problem per column', () => {
    const p = rowProblems([
      'Row 7: father_phone: Father phone must be 11 digits and start with 01 | dob: Invalid date',
      'Row 19: Group is required for classes 9-12',
      'Missing required columns: roll',
    ]);
    assert.deepEqual(p, [
      { row: 7, col: 'father_phone', text: 'Father phone must be 11 digits and start with 01' },
      { row: 7, col: 'dob', text: 'Invalid date' },
      { row: 19, col: 'group', text: 'Group is required for classes 9-12' },
      { row: null, col: '', text: 'Missing required columns: roll' },
    ]);
    assert.equal(problemLine(p), '2 rows to fix');
    assert.equal(problemLine([{ row: null, col: '', text: 'x' }]), 'The file needs fixing');
    assert.equal(problemLine([{ row: 3, col: 'dob', text: 'x' }]), '1 row to fix');
  });
  it('says where the students go', () => {
    const six = Array.from({ length: 42 }, () => ({ class: '6', section: 'A' }));
    assert.equal(importWhere(six, 2026), 'All 42 go to Class Six A, session 2026.');
    assert.equal(
      importWhere(
        [
          { class: '6', section: 'A' },
          { class: '6', section: 'B' },
          { class: '7', section: '' },
        ],
        2026,
      ),
      'They go to 3 classes for session 2026: Six A (1), Six B (1) and Seven (1).',
    );
  });
});

describe('passwords', () => {
  it('reads the login and password from the sheet', () => {
    const rows = [
      ['Login ID', 'Name', 'Batch', 'Religion', 'New Password'],
      ['2610012', 'Nusrat Jahan', '2027', 'Islam', 'mango-4821'],
    ];
    assert.deepEqual(passwordFromSheet(rows), { loginId: '2610012', password: 'mango-4821' });
    assert.equal(passwordFromSheet([['Login ID', 'Name']]), null);
    assert.equal(passwordFromSheet([]), null);
  });
  it('names the many-password sheet by place', () => {
    assert.equal(passwordsFileName('Seven B'), 'new_passwords_SevenB.xlsx');
    assert.equal(passwordsFileName(null), 'new_passwords.xlsx');
  });
});

describe('4th subject for a class', () => {
  const counts = [
    {
      group: 'Science',
      total: 48,
      subjects: [
        { subjectId: 31, count: 31 },
        { subjectId: null, count: 17 },
      ],
    },
  ];
  it('reads group numbers', () => {
    assert.deepEqual(groupNumbers(counts, 'Science', 31), { total: 48, have: 31 });
    assert.deepEqual(groupNumbers(counts, 'Science', null), { total: 48, have: 17 });
    assert.deepEqual(groupNumbers(counts, 'Commerce', 2), { total: 0, have: 0 });
  });
  it('hints and preview', () => {
    assert.equal(subjectHint(31, 48), '31 of 48 have it now');
    assert.equal(subjectHint(0, 48), 'Nobody has it yet');
    assert.equal(
      fourthPreview({ cls: 9, group: 'Science', total: 48, subject: 'Higher Math', have: 31 }),
      'All 48 Science students in Class Nine get Higher Math. 17 of them have another subject or none now, and will change.',
    );
    assert.equal(
      fourthPreview({ cls: 9, group: 'Science', total: 48, subject: 'Higher Math', have: 48 }),
      'All 48 Science students in Class Nine get Higher Math. They all have it already.',
    );
    assert.equal(
      fourthPreview({ cls: 9, group: 'Science', total: 48, subject: null, have: 17 }),
      'All 48 Science students in Class Nine will have no 4th subject.',
    );
    assert.equal(
      fourthPreview({ cls: 10, group: 'Commerce', total: 0, subject: 'Agriculture', have: 0 }),
      'Class Ten has no Commerce students this session.',
    );
    assert.equal(setLabel(48, true), 'Set for 48 students');
    assert.equal(setLabel(48, false), 'Set 4th subject');
    assert.equal(
      noSubjectsText(9, 'Humanities', 2026),
      'Class Nine Humanities has no optional subjects in 2026. Add them under Subjects first.',
    );
  });
});

describe('plain error words', () => {
  it('maps schema messages by field', () => {
    assert.equal(
      friendlyError('mother_name', 'Mother name is required'),
      'Write the mother’s name.',
    );
    assert.equal(
      friendlyError('father_phone', 'Father phone must be 11 digits and start with 01'),
      'Use 11 digits starting with 01, like 01712345678.',
    );
    assert.equal(friendlyError('religion', 'Religion is required'), 'Pick the religion.');
    assert.equal(
      friendlyError('name', 'Name must be at least 2 characters'),
      'Write at least 2 letters.',
    );
    assert.equal(friendlyError('other', 'Something'), 'Something');
  });
  it('finds rolls used twice in a file', () => {
    const rows = [
      { class: '6', section: 'A', roll: '8' },
      { class: '6', section: 'A', roll: '9' },
      { class: '6', section: 'B', roll: '8' },
      { class: '6', section: 'a', roll: '08' },
    ];
    assert.deepEqual(duplicateRolls(rows), [
      { row: 5, col: 'roll', text: 'Roll 8 is used twice, in rows 2 and 5.' },
    ]);
  });
});
