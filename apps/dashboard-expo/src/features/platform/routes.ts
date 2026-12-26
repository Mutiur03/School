/**
 * Platform (super-admin) menu: the links of `superAdminRoutes` in
 * dashboard/src/components/Sidebar.tsx plus the Expo-only pages. No icons here so
 * tests can import it; nav.ts adds them.
 */
import type { NavLink } from '@/navigation/nav-items';

export const PLATFORM_LINKS = {
  overview: {
    id: 'platform-overview',
    label: 'Overview',
    webPath: '/super_admin/dashboard',
    href: '/platform',
  },
  schools: {
    id: 'platform-schools',
    label: 'Schools',
    webPath: '/super_admin/settings/school',
    href: '/platform/schools',
  },
  examTypes: {
    id: 'platform-exam-types',
    label: 'Exam types',
    webPath: '/super_admin/settings/exams',
    href: '/platform/exam-types',
  },
  // Expo-only: the web dashboard has no classes page.
  classes: {
    id: 'platform-classes',
    label: 'Classes and sections',
    webPath: null,
    href: '/platform/classes',
  },
  sms: {
    id: 'platform-sms',
    label: 'SMS',
    webPath: '/super_admin/settings/sms',
    href: '/platform/sms',
  },
  // Expo-only: who uses the app and on which version.
  appUsage: {
    id: 'platform-app-usage',
    label: 'App usage',
    webPath: null,
    href: '/platform/app-usage',
  },
  // Expo-only: who did what, in every school.
  activity: {
    id: 'platform-activity',
    label: 'Activity',
    webPath: null,
    href: '/platform/activity',
  },
  // Phones only: the pages that are not tabs, the sign-in code and Log out.
  more: {
    id: 'platform-more',
    label: 'More',
    webPath: null,
    href: '/platform/more',
  },
} as const satisfies Record<string, NavLink>;
