/**
 * Keyboard shortcuts for attendance on a laptop (web only). The handler gets each key press
 * that is not typed into a field and returns true when it used the key.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

export interface KeyPress {
  key: string;
  ctrl: boolean;
}

const typingInto = (el: Element | null) => {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    (el as HTMLElement).isContentEditable === true
  );
};

export function useWebKeys(enabled: boolean, handler: (k: KeyPress) => boolean) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.defaultPrevented || typingInto(document.activeElement)) return;
      // A dialog (review, confirm) is open: leave its keys alone.
      if (document.querySelector('[aria-modal="true"]')) return;
      if (latest.current({ key: e.key, ctrl: e.ctrlKey || e.metaKey })) e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [enabled]);
}
