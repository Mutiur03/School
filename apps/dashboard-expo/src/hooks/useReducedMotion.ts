import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** The OS / browser asks for less motion. For core Animated; Reanimated checks it by itself. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced, () => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => sub.remove();
  }, []);
  return reduced;
}
