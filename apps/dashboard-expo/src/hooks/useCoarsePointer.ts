import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * True when the main pointer is a finger: always on iOS and Android, and on web when the browser
 * reports `(pointer: coarse)` (tablets). The shell uses it for 44px menu rows. Web starts false
 * and updates after mount, so the first render matches a mouse layout.
 */
export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(Platform.OS !== 'web');
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(pointer: coarse)');
    const update = () => setCoarse(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return coarse;
}
