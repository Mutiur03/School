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
 * Page title for the phone navbar: the label of the menu link that holds `pathname` (a dropdown
 * child wins over its group), or null when the route is not in the menu (e.g. Active sessions).
 * The home route only matches exactly, since every role route sits under it.
 */
export function titleForPath(
  pathname: string,
  entries: readonly NavEntry[],
  homeHref: NavHref,
): string | null {
  for (const entry of entries) {
    const child = entry.items?.find((item) => isActive(pathname, item.href));
    if (child) return child.label;
    if (!entry.items && isActive(pathname, entry.href, entry.href === homeHref)) return entry.label;
  }
  return null;
}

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
