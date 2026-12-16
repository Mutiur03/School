import { Platform, type GestureResponderEvent } from 'react-native';

type To = string | { pathname: string; params?: Record<string, string | number | undefined> };

function toPath(to: To): string {
  if (typeof to === 'string') return to;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(to.params ?? {})) if (v !== undefined) q.set(k, String(v));
  const s = q.toString();
  return s ? `${to.pathname}?${s}` : to.pathname;
}

/**
 * Spread on a Pressable: on web it renders a real `<a href>` so Ctrl/Cmd/Shift/middle click opens
 * a new tab. A plain click still runs `go` (client-side, guarded). Native: onPress only.
 */
export function linkProps(to: To | undefined, go: () => void) {
  if (to === undefined || Platform.OS !== 'web') return { onPress: go };
  return {
    href: toPath(to),
    onPress: (e: GestureResponderEvent) => {
      const m = e as unknown as MouseEvent;
      if (m.ctrlKey || m.metaKey || m.shiftKey || m.button === 1) return; // let browser open tab
      m.preventDefault?.();
      go();
    },
  };
}
