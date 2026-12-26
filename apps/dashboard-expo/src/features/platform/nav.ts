/** Platform shell menu: sidebar on wide screens; on phones four bottom tabs, and the full menu in the drawer. */
import {
  Building2,
  ClipboardList,
  History,
  Home,
  Layers,
  MessageSquare,
  Smartphone,
} from '@/components/ui/icons';
import type { NavConfig } from '@/navigation/nav-context';
import type { MobileTab, NavEntry } from '@/navigation/nav-items';
import { PLATFORM_LINKS as L } from './routes';

const TABS: MobileTab[] = [
  { id: L.overview.id, label: 'Overview', icon: Home, href: L.overview.href },
  { id: L.schools.id, label: 'Schools', icon: Building2, href: L.schools.href },
  { id: L.classes.id, label: 'Classes', icon: Layers, href: L.classes.href },
  { id: L.sms.id, label: 'SMS', icon: MessageSquare, href: L.sms.href },
];

const ENTRIES: NavEntry[] = [
  { ...L.overview, icon: Home, badge: L.overview.id },
  { ...L.schools, icon: Building2, section: 'Schools' },
  { ...L.classes, icon: Layers },
  { ...L.examTypes, icon: ClipboardList },
  { ...L.sms, icon: MessageSquare, badge: L.sms.id, section: 'Messages' },
  { ...L.appUsage, icon: Smartphone, section: 'Records' },
  { ...L.activity, icon: History },
];

export const PLATFORM_NAV: NavConfig = {
  title: 'Super Admin',
  homeHref: L.overview.href,
  entries: ENTRIES,
  tabs: TABS,
  search: false,
  platform: { sub: 'All schools' },
};
