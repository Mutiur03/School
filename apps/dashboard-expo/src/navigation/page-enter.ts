/** Where a new page comes in from. Plain data, so node tests can load it. */
export interface Enter {
  x: number;
  y: number;
}

/** Quick enough not to slow anyone down; the curve is the app's ease-out (cubic). */
export const ENTER_MS = 220;
const SIDE = 24;
const RISE = 8;

/** Address of a screen from its route name: ('/student', 'results/index') -> '/student/results'. */
export function routePath(base: string, name: string): string {
  const rest = name.replace(/(^|\/)index$/, '');
  return `${base === '/' ? '' : base}${rest ? `/${rest}` : ''}` || '/';
}

/**
 * Tabs slide the way the pill under the tab bar moves, a page inside another one comes from the
 * right and going back out of it from the left, everything else rises a little. null: no
 * animation (first page, or the same page opened again with other params).
 */
export function pageEnter(
  prev: string | null,
  next: string,
  tabs: readonly string[] = [],
): Enter | null {
  if (prev === null || prev === next) return null;
  const from = tabs.indexOf(prev);
  const to = tabs.indexOf(next);
  if (from >= 0 && to >= 0) return { x: to > from ? SIDE : -SIDE, y: 0 };
  // The home page is not a parent: every page of a role sits under it.
  const inside = (page: string, parent: string) =>
    parent.lastIndexOf('/') > 0 && page.startsWith(`${parent}/`);
  if (inside(next, prev)) return { x: SIDE, y: 0 };
  if (inside(prev, next)) return { x: -SIDE, y: 0 };
  return { x: 0, y: RISE };
}
