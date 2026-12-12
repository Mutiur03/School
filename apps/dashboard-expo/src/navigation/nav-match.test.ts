import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NavEntry } from './nav-items';
import { searchNav, titleForPath } from './nav-match';

// Icons are irrelevant here; nav-match never reads them.
const ENTRIES = [
  { id: 'dashboard', label: 'Dashboard', href: '/teacher', webPath: null, icon: null },
  { id: 'students', label: "Students' Info", href: '/teacher/students', webPath: null, icon: null },
  {
    id: 'mark-management',
    label: 'Mark Management',
    href: '/teacher/marks',
    webPath: null,
    icon: null,
    items: [
      { id: 'add-marks', label: 'Add Marks', href: '/teacher/marks', webPath: null },
      { id: 'view-marks', label: 'View Result', href: '/teacher/results', webPath: null },
    ],
  },
] as unknown as NavEntry[];

describe('titleForPath', () => {
  it('names the home route only on an exact match', () => {
    assert.equal(titleForPath('/teacher', ENTRIES, '/teacher'), 'Dashboard');
    assert.equal(titleForPath('/teacher/sessions', ENTRIES, '/teacher'), null);
  });

  it('prefers the dropdown child over its group', () => {
    assert.equal(titleForPath('/teacher/results', ENTRIES, '/teacher'), 'View Result');
    assert.equal(titleForPath('/teacher/marks', ENTRIES, '/teacher'), 'Add Marks');
  });

  it('matches nested routes of a top-level link', () => {
    assert.equal(titleForPath('/teacher/students/12', ENTRIES, '/teacher'), "Students' Info");
  });
});

describe('searchNav', () => {
  it('returns nothing for an empty or blank query', () => {
    assert.deepEqual(searchNav(ENTRIES, ''), []);
    assert.deepEqual(searchNav(ENTRIES, '   '), []);
  });

  it('matches labels case-insensitively, in menu order', () => {
    assert.deepEqual(
      searchNav(ENTRIES, 'RESULT').map((h) => h.id),
      ['view-marks'],
    );
    assert.deepEqual(
      searchNav(ENTRIES, 'stu').map((h) => h.id),
      ['students'],
    );
  });

  it('matches every child through its dropdown label and names the dropdown', () => {
    const hits = searchNav(ENTRIES, 'mark');
    assert.deepEqual(
      hits.map((h) => [h.id, h.group]),
      [
        ['add-marks', 'Mark Management'],
        ['view-marks', 'Mark Management'],
      ],
    );
  });
});
