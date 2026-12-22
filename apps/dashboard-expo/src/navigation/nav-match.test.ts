import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NavEntry } from './nav-items';
import { crumbForPath, offMenuTitle, railItems, searchNav, titleForPath } from './nav-match';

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
    assert.equal(offMenuTitle('/teacher/sessions'), 'Signed-in devices');
    assert.equal(offMenuTitle('/student/notifications'), 'Notifications');
    assert.equal(offMenuTitle('/teacher'), null);
  });

  it('prefers the dropdown child over its group', () => {
    assert.equal(titleForPath('/teacher/results', ENTRIES, '/teacher'), 'View Result');
    assert.equal(titleForPath('/teacher/marks', ENTRIES, '/teacher'), 'Add Marks');
  });

  it("uses a link's page title over its menu label", () => {
    const titled = [
      { id: 'staff', label: 'Staff List', title: 'Staff', href: '/staff', webPath: null },
    ] as unknown as NavEntry[];
    assert.equal(titleForPath('/staff', titled, '/'), 'Staff');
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

const SECTIONED = [
  { id: 'dashboard', label: 'Dashboard', href: '/', webPath: null, icon: null },
  {
    id: 'student',
    label: 'Students',
    href: '/students',
    webPath: null,
    icon: null,
    section: 'People',
    items: [
      { id: 'student-list', label: 'Student List', href: '/students', webPath: null },
      { id: 'alumni-list', label: 'Alumni List', href: '/alumni', webPath: null },
    ],
  },
  { id: 'staff', label: 'Staff', href: '/staff', webPath: null, icon: null },
  {
    id: 'attendance',
    label: 'Attendance',
    href: '/attendance',
    webPath: null,
    icon: null,
    section: 'Academics',
  },
] as unknown as NavEntry[];

describe('crumbForPath', () => {
  it('names the section and dropdown of a child link', () => {
    assert.equal(crumbForPath('/alumni', SECTIONED, '/'), 'People / Students');
  });

  it('carries a section over to the entries after its first one', () => {
    assert.equal(crumbForPath('/staff', SECTIONED, '/'), 'People');
    assert.equal(crumbForPath('/attendance/today', SECTIONED, '/'), 'Academics');
  });

  it('is null for links before any section and pages outside the menu', () => {
    assert.equal(crumbForPath('/', SECTIONED, '/'), null);
    assert.equal(crumbForPath('/sessions', SECTIONED, '/'), null);
  });

  it('names just the dropdown when it has no section', () => {
    assert.equal(crumbForPath('/teacher/results', ENTRIES, '/teacher'), 'Mark Management');
  });
});

describe('railItems', () => {
  it('puts a divider before each new section, never first', () => {
    assert.deepEqual(
      railItems(SECTIONED).map((r) => (r.kind === 'entry' ? r.entry.id : r.kind)),
      ['dashboard', 'divider', 'student', 'staff', 'divider', 'attendance'],
    );
  });

  it('adds no dividers to a menu without sections', () => {
    assert.ok(railItems(ENTRIES).every((r) => r.kind === 'entry'));
  });
});
