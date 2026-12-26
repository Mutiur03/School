import { useEffect, useMemo, useRef } from 'react';
import {
  PanResponder,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native';

/** A mouse drag on the web selects text; only fingers swipe. */
const isMouse = (e: GestureResponderEvent) =>
  String((e.nativeEvent as { type?: unknown }).type ?? '').startsWith('mouse');

export interface Swipe {
  /** Take the touch? Asked while the finger moves, unless a scroll view already took it. */
  start: (g: PanResponderGestureState) => boolean;
  move?: (g: PanResponderGestureState) => void;
  /** `g` is null when the system took the touch away. */
  end: (g: PanResponderGestureState | null) => void;
}

/** Touch handlers for a one-finger swipe. PanResponder: works inside RN modals and on the web. */
export function useSwipe(swipe: Swipe) {
  const on = useRef(swipe);
  useEffect(() => {
    on.current = swipe;
  });
  return useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (e, g) =>
          g.numberActiveTouches === 1 && !isMouse(e) && on.current.start(g),
        onPanResponderMove: (_e, g) => on.current.move?.(g),
        onPanResponderRelease: (_e, g) => on.current.end(g),
        onPanResponderTerminate: () => on.current.end(null),
      }).panHandlers,
    [],
  );
}
