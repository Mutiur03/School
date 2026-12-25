/**
 * Eases a new page in (web) with the browser's own animation: it runs off the main thread and
 * leaves no transform behind. Skipped under prefers-reduced-motion.
 */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { ENTER_MS, type Enter } from './page-enter';

export function PageEnter({ enter, children }: { enter: Enter | null; children: ReactNode }) {
  const ref = useRef<View>(null);
  useLayoutEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (!enter || !el?.animate) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = el.animate(
      [
        { opacity: 0, transform: `translate(${enter.x}px, ${enter.y}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: ENTER_MS, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' },
    );
    return () => animation.cancel();
  }, [enter]);
  return (
    <View ref={ref} style={{ flex: 1 }}>
      {children}
    </View>
  );
}
