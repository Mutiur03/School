/**
 * Route matching and menu search, kept free of icons / react-native so node tests can load it
 * (nav-items.ts re-exports everything here).
 */
import type { NavEntry, NavHref } from './nav-items';

/** Same rule as `isPathActive` in Sidebar.tsx, plus the Expo root route. */
export function isActive(pathname: string, href: NavHref, exact = false): boolean {
  if (href === '/') return pathname === '/' || pathname === '';
  if (exact) return pathname === href || pathname === `${href}/`;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Page title for the navbar: the title (else the label) of the menu link that holds `pathname` (a dropdown
 * child wins over its group), or null when the route is not in the menu (e.g. Signed-in devices, see offMenuTitle).
 * The home route only matches exactly, since every role route sits under it.
 */
export function titleForPath(
  pathname: string,
  entries: readonly NavEntry[],
  homeHref: NavHref,
): string | null {
  for (const entry of entries) {
    const child = entry.items?.find((item) => isActive(pathname, item.href));
    if (child) return child.title ?? child.label;
    if (!entry.items && isActive(pathname, entry.href, entry.href === homeHref))
      return entry.title ?? entry.label;
  }
  return null;
}

/** Title of a page that sits in the account menu only. Every role has its own address for it. */
export const offMenuTitle = (pathname: string): string | null =>
  /(^|\/)sessions\/?$/.test(pathname)
    ? 'Signed-in devices'
    : /(^|\/)notifications\/?$/.test(pathname)
      ? 'Notifications'
      : null;

export interface NavSearchHit<I = NavEntry['icon']> {
  id: string;
  label: string;
  href: NavHref;
  icon: I;
  /** Label of the dropdown the link sits in, shown under it in results. */
  group: string | null;
}

/**
 * Menu search for the phone drawer: every link (top-level or dropdown child) whose label, or
 * whose dropdown's label, contains the query (case-insensitive), in menu order. Empty query: [].
 */
export function searchNav(entries: readonly NavEntry[], query: string): NavSearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: NavSearchHit[] = [];
  for (const entry of entries) {
    if (entry.items) {
      for (const item of entry.items) {
        if (`${item.label} ${entry.label}`.toLowerCase().includes(q)) {
          hits.push({
            id: item.id,
            label: item.label,
            href: item.href,
            icon: entry.icon,
            group: entry.label,
          });
        }
      }
    } else if (entry.label.toLowerCase().includes(q)) {
      hits.push({
        id: entry.id,
        label: entry.label,
        href: entry.href,
        icon: entry.icon,
        group: null,
      });
    }
  }
  return hits;
}

/**
 * Where the current page sits in the menu, for the line above the page title in the wide navbar:
 * "Section / Dropdown" for a dropdown child, the section for a top-level link, null when the page
 * is not in the menu or has no section. Sections are set on the first entry of each section only,
 * so the last one seen applies.
 */
export function crumbForPath(
  pathname: string,
  entries: readonly NavEntry[],
  homeHref: NavHref,
): string | null {
  let section: string | null = null;
  for (const entry of entries) {
    if (entry.section) section = entry.section;
    if (entry.items?.some((item) => isActive(pathname, item.href))) {
      return section ? `${section} / ${entry.label}` : entry.label;
    }
    if (!entry.items && isActive(pathname, entry.href, entry.href === homeHref)) return section;
  }
  return null;
}

export type RailItem = { kind: 'entry'; entry: NavEntry } | { kind: 'divider'; id: string };

/** Top-level entries for the icon rail, with a divider where a new section starts. */
export function railItems(entries: readonly NavEntry[]): RailItem[] {
  const out: RailItem[] = [];
  entries.forEach((entry, i) => {
    if (i > 0 && entry.section && entry.section !== entries[i - 1]?.section) {
      out.push({ kind: 'divider', id: `divider-${entry.id}` });
    }
    out.push({ kind: 'entry', entry });
  });
  return out;
}
