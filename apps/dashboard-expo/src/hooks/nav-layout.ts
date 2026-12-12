import { breakpoints } from '@/theme/tokens';

/**
 * How the shell lays out navigation at a given window width (see AppShell):
 *   phone    < 768: navbar menu button -> left drawer, bottom tabs
 *   rail     768-1023: 72px icon rail; the menu button or a dropdown's icon opens the drawer over
 *            the page, so a portrait tablet keeps ~750px for content instead of ~520px
 *   sidebar  >= 1024: 250px sidebar (school header, search, account row) that can collapse to
 *            the rail
 */
export type NavLayout = 'phone' | 'rail' | 'sidebar';

export function navLayoutForWidth(width: number): NavLayout {
  if (width < breakpoints.md) return 'phone';
  return width < breakpoints.lg ? 'rail' : 'sidebar';
}
