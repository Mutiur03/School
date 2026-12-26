import { useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';
import { hasStepBack, pushStepBack, runStepBack } from '@/navigation/step-back';
import { browserBackGuardWindow, installWebBackGuard } from '@/navigation/web-back-guard';

/** The router writes a new page's history entry just after the page mounts: guard that one. */
const WEB_DELAY_MS = 400;
let webTimer: ReturnType<typeof setTimeout> | null = null;
let removeWebGuard: (() => void) | null = null;

/** One browser guard for all open steps. */
function syncWebGuard() {
  if (hasStepBack()) {
    if (removeWebGuard || webTimer) return;
    webTimer = setTimeout(() => {
      webTimer = null;
      const win = browserBackGuardWindow();
      if (!win) return;
      removeWebGuard = installWebBackGuard(win, {
        isActive: hasStepBack,
        // Forward is not a step back: let it through.
        ask: (leave, delta) => (delta > 0 || !runStepBack() ? leave() : undefined),
      });
    }, WEB_DELAY_MS);
    return;
  }
  if (webTimer) clearTimeout(webTimer);
  webTimer = null;
  removeWebGuard?.();
  removeWebGuard = null;
}

/**
 * While `onBack` is given, going back (Android back, iOS edge swipe, browser Back) leaves this
 * step inside the page instead of the page.
 */
export function useStepBack(onBack: (() => void) | undefined) {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  const active = !!onBack;
  useEffect(() => {
    if (!active) return;
    const remove = pushStepBack(() => latest.current?.());
    const android =
      Platform.OS === 'android'
        ? BackHandler.addEventListener('hardwareBackPress', runStepBack)
        : null;
    if (Platform.OS === 'web') syncWebGuard();
    return () => {
      remove();
      android?.remove();
      if (Platform.OS === 'web') syncWebGuard();
    };
  }, [active]);
}
