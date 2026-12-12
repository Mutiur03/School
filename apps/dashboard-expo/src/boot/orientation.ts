/**
 * Holds phones in portrait (see orientation-policy.ts). Imported by app/_layout so the lock is
 * requested at module load, before the first screen. app.config keeps `orientation: 'default'`
 * so tablets still rotate. Web: no-op.
 *
 * Native module: needs a build that includes expo-screen-orientation. The fingerprint runtime
 * version keeps this JS off older binaries.
 */
import * as ScreenOrientation from 'expo-screen-orientation';
import { Dimensions, Platform } from 'react-native';
import { isPhoneScreen } from './orientation-policy';

if (Platform.OS !== 'web') {
  const { width, height } = Dimensions.get('screen');
  if (isPhoneScreen(width, height)) {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
  }
}
