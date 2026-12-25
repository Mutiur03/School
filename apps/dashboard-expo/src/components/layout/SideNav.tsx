/**
 * The wide sidebar or the icon rail, with the page beside it. On collapse and expand the page
 * takes its new size at once and then only slides into place, over or off the menu, while the
 * new menu fades in: animating the width would lay the whole page out again on every frame.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { afterPaint } from '@/lib/after-paint';

const SIDEBAR_WIDTH = 250;
const RAIL_WIDTH = 72;
const SLIDE_MS = 240;

export function SideNav({
  open,
  animate,
  sidebar,
  rail,
  children,
}: {
  /** Full sidebar; false: the rail. */
  open: boolean;
  /** false: change at once (the saved choice loading after launch). */
  animate: boolean;
  sidebar: ReactNode;
  rail: ReactNode;
  /** The page. */
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const ease = animate && !reduceMotion;
  // What is fully in place; the menu being left stays under the new one until then.
  const [settled, setSettled] = useState(open);
  const moving = ease && settled !== open;
  // A new value per change, so the first frame already has the page at its old place.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- one value per change of `open`
  const progress = useMemo(() => new Animated.Value(moving ? 0 : 1), [open]);

  useEffect(() => {
    if (settled === open) return;
    if (!ease) {
      progress.setValue(1);
      setSettled(open);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: SLIDE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    const cancel = afterPaint(() =>
      animation.start(({ finished }) => {
        if (finished) setSettled(open);
      }),
    );
    return () => {
      cancel();
      animation.stop();
    };
  }, [open, settled, ease, progress]);

  const from = open ? RAIL_WIDTH - SIDEBAR_WIDTH : SIDEBAR_WIDTH - RAIL_WIDTH;
  const layer = (full: boolean) => {
    const current = full === open;
    if (!current && !moving) return null;
    return (
      <Animated.View
        key={full ? 'sidebar' : 'rail'}
        pointerEvents={current ? 'auto' : 'none'}
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          flexDirection: 'row',
          zIndex: current ? 1 : 0,
          opacity: current ? progress : 1,
        }}
      >
        {full ? sidebar : rail}
      </Animated.View>
    );
  };

  return (
    <View className="flex-1 flex-row overflow-hidden">
      {/* At rest the menu's edge shadow lies over the page; while moving the page is on top. */}
      <View
        testID="side-nav"
        style={{ width: open ? SIDEBAR_WIDTH : RAIL_WIDTH, zIndex: moving ? 0 : 2 }}
      >
        {layer(true)}
        {layer(false)}
      </View>
      <Animated.View
        testID="page-column"
        style={{
          flex: 1,
          minWidth: 0,
          zIndex: 1,
          transform: moving
            ? [
                {
                  translateX: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [from, 0],
                  }),
                },
              ]
            : [],
        }}
      >
        <View className="bg-background min-w-0 flex-1">{children}</View>
        {moving ? <View className="bg-border absolute -left-px bottom-0 top-0 w-px" /> : null}
      </Animated.View>
    </View>
  );
}
