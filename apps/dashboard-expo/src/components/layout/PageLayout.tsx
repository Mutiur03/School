/**
 * Page frame, mirroring the dashboard pages: `mx-auto max-w-7xl p-4 sm:p-6 lg:p-8 space-y-6`
 * with a header of `text-2xl font-bold` title, `text-sm text-muted-foreground` subtitle and
 * right-aligned actions (pages/Admin/Dashboard.tsx, components/PageHeader.tsx).
 * The width comes from PageWidth, shared with the full-height pages.
 */
import { PageWidth } from '@/components/layout/PageWidth';
import { QuietSelectContext } from '@/components/ui/select-parts';
import { cn } from '@/lib/utils';
import { useState, type ReactNode } from 'react';
import { RefreshControl, View } from 'react-native';
import { FormChain } from '@/components/ui/form-chain';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { Text } from '@/components/ui/Text';

export function PageLayout({
  title,
  titleAccessory,
  description,
  actions,
  badge,
  children,
  onRefresh,
  refreshing = false,
  footer,
  dockFooter = false,
  hideHeader = false,
  scrollKey = 'page',
}: {
  title: string;
  /** Rendered inline after the title (e.g. the Session selector on Student List). */
  titleAccessory?: ReactNode;
  /** A line under the title; a node (e.g. a loading bar) is shown as is. */
  description?: ReactNode;
  actions?: ReactNode;
  badge?: ReactNode;
  children: ReactNode;
  /** Pull-to-refresh (native; react-native-web renders no pull gesture). */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Pinned under the scroll area (e.g. the "N unsaved" bar on Marks entry). */
  footer?: ReactNode;
  /** The footer is a full-width bar below the scroll area, not one floating over it. */
  dockFooter?: boolean;
  /** The page draws its own header (e.g. a school's page with its logo and actions). */
  hideHeader?: boolean;
  /** Set per step on a page with steps (a list, then one item): each keeps its own scroll place. */
  scrollKey?: string;
}) {
  // The scroll view is wrapped by its RefreshControl, so once there is one it stays (disabled
  // while a form has edits): taking it away would remount the page and drop what was typed.
  const [hasRefresh, setHasRefresh] = useState(!!onRefresh);
  if (onRefresh && !hasRefresh) setHasRefresh(true);
  const page = (
    <KeyboardAwareScrollView
      remember={{ name: scrollKey, view: title }}
      // A showing footer bar floats over the bottom: leave room so the last row stays reachable.
      contentContainerClassName={cn(
        'grow p-4 sm:p-6 lg:p-8',
        footer && !dockFooter && 'pb-28 sm:pb-28 lg:pb-28',
      )}
      refreshControl={
        hasRefresh ? (
          <RefreshControl enabled={!!onRefresh} refreshing={refreshing} onRefresh={onRefresh} />
        ) : undefined
      }
    >
      <PageWidth className="gap-6">
        {hideHeader ? null : (
          <View className="mb-2 flex-row flex-wrap items-start justify-between gap-4">
            <View className="shrink">
              <View className="flex-row flex-wrap items-center gap-3">
                <Text size="2xl" weight="bold" color="heading" accessibilityRole="header">
                  {title}
                </Text>
                <QuietSelectContext.Provider value>{titleAccessory}</QuietSelectContext.Provider>
                {badge}
              </View>
              {typeof description === 'string' && description ? (
                <Text size="sm" color="mutedForeground" tabular className="mt-1">
                  {description}
                </Text>
              ) : description ? (
                <View className="mt-1 min-h-5 justify-center">{description}</View>
              ) : null}
            </View>
            {/* max-w-full: without a width cap the row sizes to its content and never wraps. */}
            {actions ? (
              <View className="max-w-full shrink flex-row flex-wrap gap-2">{actions}</View>
            ) : null}
          </View>
        )}
        <FormChain>{children}</FormChain>
      </PageWidth>
    </KeyboardAwareScrollView>
  );
  // Always wrapped, footer or not: a bar that shows up on the first edit must not remount the
  // scroll view (it would drop the focus and what was typed).
  return (
    <View className="flex-1">
      {page}
      {footer}
    </View>
  );
}
