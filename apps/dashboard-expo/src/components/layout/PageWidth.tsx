/**
 * One page width for every dashboard page: content stops at 1280px (Tailwind `max-w-7xl`)
 * and sits centred, so wide screens show every page at the same width.
 *
 * `inset` is the page's own side padding when it lives inside this box (full-height pages
 * that pad each row). The box grows by that much on each side, so the content edges line up
 * with pages that pad outside it (PageLayout).
 */
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { cn } from '@/lib/utils';

export const PAGE_MAX_WIDTH = 1280;

export function PageWidth({
  children,
  inset = 0,
  className,
  style,
  testID,
}: {
  children: ReactNode;
  inset?: number;
  className?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      className={cn('w-full self-center', className)}
      style={[{ maxWidth: PAGE_MAX_WIDTH + inset * 2 }, style]}
    >
      {children}
    </View>
  );
}
