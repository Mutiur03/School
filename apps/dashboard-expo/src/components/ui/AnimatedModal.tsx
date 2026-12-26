/**
 * Modal with a proper enter/exit animation. RN's built-in `animationType` moves the whole screen,
 * so the dark scrim slides up with a bottom sheet. Here the scrim only fades while the content
 * animates on its own: `sheet` slides up from the bottom, `drawer` slides in from the left edge,
 * `center` fades and scales in, `popover` fades and drops in a few px. The modal stays mounted until the exit animation has finished.
 * A sheet closes by dragging it down and the drawer by swiping it left, through `onRequestClose`,
 * the same as Android's back; when the caller keeps it open it springs back.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type PanResponderGestureState,
} from 'react-native';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useStepBack } from '@/hooks/useStepBack';
import { useSwipe } from '@/hooks/useSwipe';
import { afterPaint } from '@/lib/after-paint';
import { BACK_EDGE, isSwipe, swipeDone } from '@/navigation/swipe-model';

type Variant = 'sheet' | 'drawer' | 'center' | 'popover';

/** Just past the widest drawer (MobileDrawer) and its shadow, so all of the slide is visible. */
const DRAWER_TRAVEL = 340;

/** Web: which moves the browser leaves to us (lists inside still scroll). */
const web = (touchAction: string): object => (Platform.OS === 'web' ? { touchAction } : {});
const TOUCH = { down: web('pinch-zoom'), left: web('pan-y pinch-zoom'), edge: {} };

export function AnimatedModal({
  visible,
  onRequestClose,
  variant,
  scrimOpacity = 0.5,
  fullScreen = false,
  children,
}: {
  visible: boolean;
  onRequestClose: () => void;
  variant: Variant;
  /** 0 for no scrim (e.g. a dropdown menu). */
  scrimOpacity?: number;
  /** A sheet that covers the screen like a page: no drag down; the iOS edge swipe closes it. */
  fullScreen?: boolean;
  /** Full-screen layout: the caller positions its own card (and tap-away catcher) inside. */
  children: ReactNode;
}) {
  const { height, width } = useWindowDimensions();
  const progress = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  // The web's Back closes the modal, as Android's does (RN's Modal does that part itself).
  useStepBack(Platform.OS === 'web' && visible ? onRequestClose : undefined);

  const drag = useRef(new Animated.Value(0)).current;
  const isOpen = useRef(visible);
  useEffect(() => {
    isOpen.current = visible;
    if (visible) drag.setValue(0);
  }, [visible, drag]);
  const swipe =
    variant === 'drawer' ? 'left' : variant !== 'sheet' ? null : fullScreen ? 'edge' : 'down';
  const settle = () =>
    Animated.spring(drag, {
      toValue: 0,
      bounciness: 0,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  const along = (g: PanResponderGestureState) =>
    swipe === 'down' ? g.dy : swipe === 'left' ? -g.dx : g.dx;
  const pan = useSwipe({
    start: (g) => {
      if (!swipe || !isOpen.current) return false;
      if (swipe === 'edge' && (Platform.OS !== 'ios' || g.moveX - g.dx > BACK_EDGE)) return false;
      return isSwipe(along(g), swipe === 'down' ? g.dx : g.dy);
    },
    move: (g) => {
      if (swipe !== 'edge') drag.setValue(Math.max(0, along(g)) * (swipe === 'left' ? -1 : 1));
    },
    end: (g) => {
      if (!g || !swipeDone(along(g), swipe === 'down' ? g.vy : Math.abs(g.vx))) {
        settle();
        return;
      }
      onRequestClose();
      // Still open (busy, or it asks about unsaved work first): back into place.
      setTimeout(() => isOpen.current && settle(), 80);
    },
  });

  useEffect(() => {
    if (visible) setMounted(true);
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: reduceMotion ? 0 : visible ? 260 : 200,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    const start = () =>
      animation.start(({ finished }) => {
        if (finished && !visible) setMounted(false);
      });
    const cancel = visible ? afterPaint(start) : start();
    return () => {
      cancel?.();
      animation.stop();
    };
  }, [visible, progress, reduceMotion]);

  const content =
    variant === 'sheet'
      ? {
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) },
            { translateY: drag },
          ],
        }
      : variant === 'drawer'
        ? {
            transform: [
              {
                translateX: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-Math.min(width, DRAWER_TRAVEL), 0],
                }),
              },
              { translateX: drag },
            ],
          }
        : variant === 'center'
          ? {
              opacity: progress,
              transform: [
                { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
              ],
            }
          : {
              opacity: progress,
              transform: [
                { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }) },
              ],
            };

  return (
    <Modal
      transparent
      visible={visible || mounted}
      animationType="none"
      onRequestClose={onRequestClose}
    >
      {scrimOpacity > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: '#000', opacity: Animated.multiply(progress, scrimOpacity) },
          ]}
        />
      ) : null}
      <Animated.View {...pan} style={[StyleSheet.absoluteFill, content, swipe && TOUCH[swipe]]}>
        <View style={StyleSheet.absoluteFill}>{children}</View>
      </Animated.View>
    </Modal>
  );
}
