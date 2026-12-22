/**
 * Student menu: one flat list, named like the pages, with the unread count on Notices (the tab's
 * badge, set by the student layout).
 */
import { Bell, CalendarDays, ClipboardList, Home, User } from '@/components/ui/icons';
import type { NavConfig } from '@/navigation/nav-context';
import type { MobileTab, NavEntry } from '@/navigation/nav-items';
import { STUDENT_TAB_SPEC } from '@/navigation/tab-spec';

// See navigation/tab-spec.ts: Notices in the old Results slot; Results and My profile in the drawer.
const TAB_ICONS = { home: Home, notices: Bell, calendar: CalendarDays } as const;
const TABS: MobileTab[] = STUDENT_TAB_SPEC.map((t) => ({
  id: t.id,
  label: t.label,
  href: t.href,
  icon: TAB_ICONS[t.icon],
}));

const ENTRIES: NavEntry[] = [
  {
    id: 'dashboard',
    label: 'Home',
    icon: Home,
    webPath: '/student/dashboard',
    href: '/student',
  },
  {
    id: 'attendance',
    label: 'Attendance',
    icon: CalendarDays,
    webPath: '/student/profile?tab=attendance',
    href: '/student/attendance',
  },
  {
    id: 'result',
    label: 'Results',
    icon: ClipboardList,
    webPath: '/student/result',
    href: '/student/results',
  },
  {
    id: 'notices',
    label: 'Notices',
    icon: Bell,
    webPath: null,
    href: '/student/notices',
    badge: 'notices',
  },
  {
    id: 'profile',
    label: 'My profile',
    icon: User,
    webPath: '/student/profile',
    href: '/student/profile',
  },
];

export const STUDENT_NAV: NavConfig = {
  title: 'Student',
  homeHref: '/student',
  entries: ENTRIES,
  tabs: TABS,
  search: false,
};
