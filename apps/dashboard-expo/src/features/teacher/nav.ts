/** Teacher menu: one flat list, named like the pages. Results and Notices are only in the menu. */
import {
  BarChart3,
  Bell,
  CalendarCheck,
  ClipboardList,
  Footprints,
  GraduationCap,
  Home,
  User,
} from '@/components/ui/icons';
import type { NavConfig } from '@/navigation/nav-context';
import type { MobileTab, NavEntry } from '@/navigation/nav-items';
import { TEACHER_LINKS as L } from './routes';

const TABS: MobileTab[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home, href: L.dashboard.href },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck, href: L.attendance.href },
  { id: 'add-marks', label: 'Marks', icon: ClipboardList, href: L.addMarks.href },
  { id: 'students', label: 'Students', icon: GraduationCap, href: L.students.href },
];

/** Badge of unread notices, set by the teacher layout (NoticeBadgeSync). */
export const TEACHER_NOTICE_BADGE = 'teacher-notices';

const ENTRIES: NavEntry[] = [
  { ...L.dashboard, icon: Home },
  { ...L.attendance, icon: CalendarCheck, section: 'Classes' },
  { ...L.stayCheck, icon: Footprints },
  { ...L.addMarks, icon: ClipboardList },
  { ...L.viewMarks, icon: BarChart3 },
  { ...L.students, icon: GraduationCap },
  { ...L.notices, icon: Bell, section: 'School', badge: TEACHER_NOTICE_BADGE },
  { ...L.settings, icon: User },
];

export const TEACHER_NAV: NavConfig = {
  title: 'Teacher',
  homeHref: L.dashboard.href,
  entries: ENTRIES,
  tabs: TABS,
  search: false,
};
