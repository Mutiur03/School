/**
 * A marker that glides to its new place when `x` / `width` change: the pill behind the active
 * tab or segment, a tab's underline, a switch's knob. Native: Reanimated (already in the native
 * bundle, NativeWind loads it), instant under reduced motion. Web uses Slide.web.tsx.
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SLIDE_MS, type SlideProps } from './slide-geometry';

const TIMING = { duration: SLIDE_MS, easing: Easing.out(Easing.cubic) };

export function Slide({ x, width, top, bottom, height, className, style, testID }: SlideProps) {
  // Starts in place, so nothing moves on the first render.
  const left = useSharedValue(x);
  const size = useSharedValue(width);
  useEffect(() => {
    left.value = withTiming(x, TIMING);
    size.value = withTiming(width, TIMING);
  }, [x, width, left, size]);
  const moving = useAnimatedStyle(() => ({
    width: size.value,
    transform: [{ translateX: left.value }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      testID={testID}
      style={[{ position: 'absolute', left: 0, top, bottom, height }, moving]}
    >
      <View className={className} style={[{ flex: 1 }, style]} />
    </Animated.View>
  );
}
