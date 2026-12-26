/**
 * Page frame that listens for swipes from the left edge: back on iOS (pages are not in a native
 * stack, so the system swipe is not there), the menu elsewhere. Android's own back gesture and
 * the browser's are handled by useStepBack and LeaveGuard.
 */
import { useRouter } from 'expo-router';
import { useRef } from 'react';
import { Platform, View, type ViewProps } from 'react-native';
import { useSwipe } from '@/hooks/useSwipe';
import { useGuardedAction } from '@/navigation/LeaveGuard';
import { hasStepBack, runStepBack } from '@/navigation/step-back';
import { edgeSwipe, isSwipe, swipeDone } from '@/navigation/swipe-model';

/** Web: sideways moves are ours, scrolling and pinch zoom stay with the browser. */
const TOUCH: object = Platform.OS === 'web' ? { touchAction: 'pan-y pinch-zoom' } : {};

export function EdgeSwipe({ onOpenMenu, style, ...view }: ViewProps & { onOpenMenu?: () => void }) {
  const router = useRouter();
  const guarded = useGuardedAction();
  const action = useRef<'back' | 'menu' | null>(null);
  const pan = useSwipe({
    start: (g) => {
      if (!isSwipe(g.dx, g.dy)) return false;
      action.current = edgeSwipe({
        os: Platform.OS,
        x: g.moveX - g.dx,
        canGoBack: router.canGoBack(),
        inStep: hasStepBack(),
        hasMenu: !!onOpenMenu,
      });
      return action.current !== null;
    },
    end: (g) => {
      if (!g || !swipeDone(g.dx, g.vx)) return;
      if (action.current === 'menu') onOpenMenu?.();
      else if (!runStepBack()) guarded(() => router.back());
    },
  });
  return <View {...view} {...pan} style={[style, TOUCH]} />;
}
