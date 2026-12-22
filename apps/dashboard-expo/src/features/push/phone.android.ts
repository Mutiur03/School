/**
 * Push notifications on Android, straight from Firebase (no Expo push service).
 * A build made without google-services.json has no Firebase (`extra.push` in app.config.ts): then
 * this is null and the app runs as if notifications didn't exist.
 */
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking } from 'react-native';
import { LIST_URL, type PushPermission } from './model';
import type { PushPhone, PushTap } from './phone';

export type { PushPhone, PushTap } from './phone';

/** Same id as `ANDROID_CHANNEL` on the server and `defaultChannel` in app.config.ts. */
const CHANNEL = 'school';

const state = (p: Notifications.NotificationPermissionsStatus): PushPermission =>
  p.status === 'granted' ? 'granted' : p.canAskAgain ? 'ask' : 'blocked';

/** Android 13+ only asks once the app has a channel. */
let channel: Promise<unknown> | null = null;
const ready = () =>
  (channel ??= Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'School notifications',
    importance: Notifications.AndroidImportance.HIGH,
  }).catch((e: unknown) => {
    channel = null;
    throw e;
  }));

const phone: PushPhone = {
  async permission() {
    await ready();
    return state(await Notifications.getPermissionsAsync());
  },
  async ask() {
    await ready();
    return state(await Notifications.requestPermissionsAsync());
  },
  async token() {
    const { data } = await Notifications.getDevicePushTokenAsync();
    return String(data);
  },
  onNewToken(changed) {
    const sub = Notifications.addPushTokenListener(changed);
    return () => sub.remove();
  },
  onArrive(arrived) {
    const sub = Notifications.addNotificationReceivedListener(arrived);
    return () => sub.remove();
  },
  onTap(tapped) {
    // The tap that started the app may come from the last response, the listener or both.
    let last: string | null = null;
    const handle = (r: Notifications.NotificationResponse | null) => {
      if (!r) return;
      const { request, date } = r.notification;
      const id = `${request.identifier}:${date}`;
      if (id === last) return;
      last = id;
      Notifications.clearLastNotificationResponse();
      tapped({ url: request.content.data?.url } satisfies PushTap);
    };
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    handle(Notifications.getLastNotificationResponse());
    return () => sub.remove();
  },
  async openSettings() {
    try {
      await IntentLauncher.startActivityAsync(
        IntentLauncher.ActivityAction.APP_NOTIFICATION_SETTINGS,
        {
          extra: { 'android.provider.extra.APP_PACKAGE': Constants.expoConfig?.android?.package },
        },
      );
    } catch {
      await Linking.openSettings();
    }
  },
};

const hasFirebase = Constants.expoConfig?.extra?.push === true;

if (hasFirebase) {
  // While the app is open Android shows nothing by itself.
  Notifications.setNotificationHandler({
    handleNotification: async ({ request }) => {
      // The open app already says it: the bell and its "marksheets are ready" message.
      const show = request.content.data?.url !== LIST_URL;
      return {
        shouldShowBanner: show,
        shouldShowList: show,
        shouldPlaySound: show,
        shouldSetBadge: false,
      };
    },
  });
}

export const pushPhone: PushPhone | null = hasFirebase ? phone : null;
