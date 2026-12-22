/** Teacher menu data (no icons, so tests can import it). nav.ts adds the icons and sections. */
import type { NavLink } from '@/navigation/nav-items';

export const TEACHER_LINKS = {
  dashboard: {
    id: 'dashboard',
    label: 'Dashboard',
    webPath: '/teacher/dashboard',
    href: '/teacher',
  },
  students: {
    id: 'students',
    label: 'Students',
    webPath: '/teacher/students',
    href: '/teacher/students',
  },
  attendance: {
    id: 'attendance',
    label: 'Attendance',
    webPath: '/teacher/attendance',
    href: '/teacher/attendance',
  },
  stayCheck: {
    id: 'stay-check',
    label: 'Running Away',
    webPath: '/teacher/attendance-double',
    href: '/teacher/attendance-double',
  },
  addMarks: {
    id: 'add-marks',
    label: 'Marks entry',
    webPath: '/teacher/mark-management',
    href: '/teacher/marks',
  },
  viewMarks: {
    id: 'view-marks',
    label: 'Results',
    webPath: '/teacher/result/view-marks',
    href: '/teacher/results',
  },
  notices: {
    id: 'notices',
    label: 'Notices',
    webPath: '/teacher/notices',
    href: '/teacher/notices',
  },
  settings: {
    id: 'settings',
    label: 'My profile',
    webPath: '/teacher/settings',
    href: '/teacher/settings',
  },
} as const satisfies Record<string, NavLink>;
