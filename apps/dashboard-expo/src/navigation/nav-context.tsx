/**
 * Which menu the shell shows. The admin dashboard is the default; the student home provides
 * its own (dashboard/src/components/Sidebar.tsx `studentRoutes` plus Attendance and Notices).
 */
import { createContext, useContext, type ReactNode } from 'react';
import { ADMIN_NAV, MOBILE_TABS, type MobileTab, type NavEntry, type NavHref } from './nav-items';

export interface NavConfig {
  /** Navbar role title, as on the web ("Admin", "Student"). */
  title: string;
  homeHref: NavHref;
  entries: readonly NavEntry[];
  tabs: readonly MobileTab[];
  /** Search box at the top of the phone drawer. On for long menus (admin). */
  search: boolean;
  /**
   * Super admin only: the line under "Super Admin" in the menu header, and the phone's More page,
   * which holds the pages that are not tabs (there is no drawer; those pages get a back arrow).
   */
  platform?: { sub: string; moreHref: NavHref };
}

export const ADMIN_NAV_CONFIG: NavConfig = {
  title: 'Admin',
  homeHref: '/',
  entries: ADMIN_NAV,
  tabs: MOBILE_TABS,
  search: true,
};

const NavContext = createContext<NavConfig>(ADMIN_NAV_CONFIG);

export function NavProvider({ value, children }: { value: NavConfig; children: ReactNode }) {
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export const useNav = () => useContext(NavContext);
