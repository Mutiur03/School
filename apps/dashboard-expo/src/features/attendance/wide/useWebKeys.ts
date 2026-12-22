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
    // Ctrl keys are taken first (capture): a focused button swallows Enter and presses itself, so
    // Ctrl+Enter right after clicking a student would switch that student back.
    const onKey = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl !== (e.eventPhase === Event.CAPTURING_PHASE)) return;
      if (e.altKey || e.defaultPrevented || typingInto(document.activeElement)) return;
      // A dialog (review, confirm) is open: leave its keys alone.
      if (document.querySelector('[aria-modal="true"]')) return;
      if (!latest.current({ key: e.key, ctrl })) return;
      e.preventDefault();
      if (ctrl) e.stopPropagation();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [enabled]);
}
