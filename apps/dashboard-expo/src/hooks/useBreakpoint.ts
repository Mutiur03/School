import { useWindowDimensions } from 'react-native';
import { breakpoints } from '@/theme/tokens';

/**
 * mobile  < 768: navbar menu button -> left drawer, plus bottom tabs (the web uses a burger here)
 * desktop >= 768: persistent navigation beside the page (icon rail below 1024px, 250px sidebar
 *                 from 1024px; the shell's split is in nav-layout.ts)
 */
export type Breakpoint = 'mobile' | 'desktop';

export function breakpointForWidth(width: number): Breakpoint {
  return width >= breakpoints.md ? 'desktop' : 'mobile';
}

export function useBreakpoint(): Breakpoint {
  const { width } = useWindowDimensions();
  return breakpointForWidth(width);
}

/** Tailwind-style width checks (`sm:`, `lg:`) for page-level grids and padding. */
export function useMinWidth(key: keyof typeof breakpoints): boolean {
  const { width } = useWindowDimensions();
  return width >= breakpoints[key];
}
