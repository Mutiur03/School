/**
 * One page width for every dashboard page: content stops at 1280px (Tailwind `max-w-7xl`)
 * and sits centred, so wide screens show every page at the same width.
 *
 * `inset` is the page's own side padding when it lives inside this box (full-height pages
 * that pad each row). The box grows by that much on each side, so the content edges line up
 * with pages that pad outside it (PageLayout).
 *
 * `pagePad` is the one side padding for every page, the same steps as PageLayout's
 * `p-4 sm:p-6 lg:p-8` (16, 24, 32), so all pages start their content at the same edge.
 *
 * `full` drops the limit, for wide tables that would scroll sideways at 1280px
 * (marks entry, results).
 */
import type { ReactNode } from 'react';
import { useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { cn } from '@/lib/utils';

export const PAGE_MAX_WIDTH = 1280;

/** Side padding by window width, matching PageLayout's `p-4 sm:p-6 lg:p-8`. */
export function pagePad(width: number): number {
  return width >= 1024 ? 32 : width >= 640 ? 24 : 16;
}

/** `pagePad` for the current window. */
export function usePagePad(): number {
  return pagePad(useWindowDimensions().width);
}

export function PageWidth({
  children,
  inset = 0,
  full = false,
  className,
  style,
  testID,
}: {
  children: ReactNode;
  inset?: number;
  full?: boolean;
  className?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      className={cn('w-full self-center', className)}
      style={[full ? null : { maxWidth: PAGE_MAX_WIDTH + inset * 2 }, style]}
    >
      {children}
    </View>
  );
}
