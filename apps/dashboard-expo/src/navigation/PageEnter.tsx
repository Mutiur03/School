/**
 * Eases a new page in on the UI thread (native), so it stays smooth while the page is still
 * loading its data. Instant when the OS asks for reduced motion (Reanimated's default). Web uses
 * PageEnter.web.tsx, which keeps Reanimated out of the web bundle.
 */
import { useEffect, type ReactNode } from 'react';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { ENTER_MS, type Enter } from './page-enter';

export function PageEnter({ enter, children }: { enter: Enter | null; children: ReactNode }) {
  const progress = useSharedValue(enter ? 0 : 1);
  const x = enter?.x ?? 0;
  const y = enter?.y ?? 0;
  useEffect(() => {
    progress.value = withTiming(1, { duration: ENTER_MS, easing: Easing.out(Easing.cubic) });
  }, [progress]);
  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateX: (1 - progress.value) * x }, { translateY: (1 - progress.value) * y }],
  }));
  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}
