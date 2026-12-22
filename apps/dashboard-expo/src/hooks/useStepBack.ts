import { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';

/** Android's back button leaves a step inside a page instead of the page. */
export function useStepBack(onBack: () => void) {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => back.remove();
  });
}
