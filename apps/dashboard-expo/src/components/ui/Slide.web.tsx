/**
 * Web version of Slide: a CSS transition with the same timing, so Reanimated (~0.8 MB) stays out
 * of the web bundle. `motion-reduce:transition-none` honours prefers-reduced-motion.
 */
import { View } from 'react-native';
import type { SlideProps } from './slide-geometry';

export function Slide({ x, width, top, bottom, height, className, style, testID }: SlideProps) {
  return (
    <View
      pointerEvents="none"
      testID={testID}
      className="absolute left-0 transition-[transform,width] duration-200 ease-out motion-reduce:transition-none"
      style={{ top, bottom, height, width, transform: [{ translateX: x }] }}
    >
      <View className={className} style={[{ flex: 1 }, style]} />
    </View>
  );
}
