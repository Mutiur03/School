/** What a swipe means (pure part of EdgeSwipe and AnimatedModal). */

/** iOS: a swipe from this close to the left edge goes back, as in every iOS app. */
export const BACK_EDGE = 32;
/** Wider than the edge: Android keeps the outer strip for its own back gesture. */
export const MENU_EDGE = 80;

export function edgeSwipe(s: {
  os: string;
  /** Where the finger went down, from the left. */
  x: number;
  canGoBack: boolean;
  inStep: boolean;
  hasMenu: boolean;
}): 'back' | 'menu' | null {
  if (s.os === 'ios' && s.x <= BACK_EDGE && (s.canGoBack || s.inStep)) return 'back';
  if (s.x <= MENU_EDGE && s.hasMenu && !s.inStep) return 'menu';
  return null;
}

/**
 * The finger moved `along` the wanted direction, clearly more than `across` it. The distance is
 * past the point where a scroll view takes the touch for itself, so scrolling always wins.
 */
export const isSwipe = (along: number, across: number) =>
  along > 20 && along > Math.abs(across) * 1.5;

/** On release: far enough, or a quick flick. */
export const swipeDone = (along: number, velocity: number) =>
  along > 90 || (along > 16 && velocity > 0.5);
