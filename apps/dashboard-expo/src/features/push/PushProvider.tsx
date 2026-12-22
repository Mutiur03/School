/**
 * Push notifications for the signed-in person on this phone: whether Android allows them, what they
 * picked here, and telling the school's server about it (PUT/DELETE /api/push-devices/current).
 * The server ties the phone to this sign-in, so logging out stops the notifications by itself.
 *
 * usePush() is null wherever there is nothing to show: the website, a build without Firebase,
 * platform mode, or while the phone is still being asked.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Dimensions } from 'react-native';
import { isPhoneScreen } from '@/boot/orientation-policy';
import { useToast } from '@/components/ui/Toast';
import { requestNotificationList } from '@/features/notifications/open-request';
import { useGuardedAction } from '@/navigation/LeaveGuard';
import { isAppRole, ROLE_HOME } from '@/navigation/role-routes';
import { useApi, useSession } from '@/session/ApiProvider';
import { privateQueryKey, TENANT_ROOT } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { useTenantStorage } from '@/tenant/useTenantStorage';
import {
  ASK_TEXT,
  KIND_ROWS,
  parseChoice,
  shouldAsk,
  tapTarget,
  toggled,
  viewOf,
  type KindRow,
  type PushChoice,
  type PushKind,
  type PushPermission,
  type PushView,
} from './model';
import { pushPhone, type PushTap } from './phone';

const PATH = '/api/push-devices/current';
const NO_ROWS: readonly KindRow[] = [];

export interface Push {
  view: PushView;
  /** Show the card on Home. */
  asking: boolean;
  /** The line on that card. */
  askText: string;
  rows: readonly KindRow[];
  isOn: (kind: PushKind) => boolean;
  /** A change is on its way to the server. */
  busy: boolean;
  /** "phone" or "tablet", for the texts. */
  device: 'phone' | 'tablet';
  turnOn: () => Promise<void>;
  turnOff: () => Promise<void>;
  setKind: (kind: PushKind, on: boolean) => Promise<void>;
  notNow: () => void;
  openSettings: () => void;
}

const PushContext = createContext<Push | null>(null);
export const usePush = () => useContext(PushContext);

export function PushProvider({ children }: { children: ReactNode }) {
  const { client } = useApi();
  const { status, user } = useSession();
  const storage = useTenantStorage();
  const toast = useToast();
  const role = isAppRole(user?.role) ? user.role : null;
  const rows = role ? KIND_ROWS[role] : NO_ROWS;
  // Whose choices these are; null until the sign-in is confirmed or where there is nothing to do.
  const owner =
    pushPhone && status === 'authenticated' && user && rows.length
      ? `push.${role}.${user.id}`
      : null;

  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [saved, setSaved] = useState<{ owner: string; choice: PushChoice } | null>(null);
  const [busy, setBusy] = useState(false);
  const choice = saved && saved.owner === owner ? saved.choice : null;
  const view = owner && permission && choice ? viewOf(permission, choice) : null;

  // What the server was last told in this sign-in, so coming back to the app doesn't repeat it.
  const told = useRef<string | null>(null);
  const working = useRef(false);

  const save = useCallback(
    (next: PushChoice) => {
      if (!owner) return;
      setSaved({ owner, choice: next });
      storage.set(owner, JSON.stringify(next)).catch(() => {});
    },
    [owner, storage],
  );

  const tell = useCallback(
    async (off: readonly string[]) => {
      if (!pushPhone) return;
      const body = { token: await pushPhone.token(), off };
      const key = JSON.stringify([owner, body]);
      if (told.current === key) return;
      await client.put(PATH, body);
      told.current = key;
    },
    [client, owner],
  );

  useEffect(() => {
    told.current = null;
    if (!owner || !pushPhone) return;
    const phone = pushPhone;
    let active = true;
    const look = () =>
      phone.permission().then(
        (p) => active && setPermission(p),
        () => {},
      );
    void look();
    storage
      .get(owner)
      .catch(() => null)
      .then((raw) => active && setSaved({ owner, choice: parseChoice(raw) }));
    // They may come back from the phone's settings.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void look();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [owner, storage]);

  // Keeps the server's copy right on every start, sign-in and return to the app. Quiet when it
  // fails (offline, or a server that doesn't know notifications yet): the next return tries again.
  const off = choice?.off;
  useEffect(() => {
    if (view !== 'on' || !off || !pushPhone) return;
    const sync = () => {
      if (!working.current) tell(off).catch(() => {});
    };
    sync();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') sync();
    });
    const forget = pushPhone.onNewToken(sync);
    return () => {
      sub.remove();
      forget();
    };
  }, [view, off, tell]);

  /** Shows the change at once and puts the old choice back when the server didn't take it. */
  const change = useCallback(
    async (next: PushChoice, send: () => Promise<unknown>, failure: string) => {
      if (!choice || working.current) return;
      working.current = true;
      setBusy(true);
      save(next);
      try {
        await send();
      } catch {
        save(choice);
        toast.error(failure);
      } finally {
        working.current = false;
        setBusy(false);
      }
    },
    [choice, save, toast],
  );

  const push = useMemo<Push | null>(() => {
    if (!role || !view || !choice || !permission || !pushPhone) return null;
    const phone = pushPhone;
    return {
      view,
      asking: shouldAsk(permission, choice),
      askText: ASK_TEXT[role],
      rows,
      isOn: (kind) => !choice.off.includes(kind),
      busy,
      device: isPhoneScreen(Dimensions.get('screen').width, Dimensions.get('screen').height)
        ? 'phone'
        : 'tablet',
      turnOn: async () => {
        const answer = await phone.ask().catch(() => permission);
        setPermission(answer);
        if (answer !== 'granted') {
          // They said no to Android: that answers the card too.
          save({ ...choice, notNow: true });
          return;
        }
        await change(
          { ...choice, on: true },
          () => tell(choice.off),
          'Couldn’t turn on notifications. Check the internet and try again.',
        );
      },
      turnOff: () =>
        change(
          { ...choice, on: false },
          async () => {
            await client.delete(PATH);
            told.current = null;
          },
          'Couldn’t turn off notifications. Check the internet and try again.',
        ),
      setKind: (kind, on) => {
        const next = toggled(choice.off, kind, on);
        return change(
          { ...choice, off: next },
          () => tell(next),
          'Couldn’t save that. Check the internet and try again.',
        );
      },
      notNow: () => save({ ...choice, notNow: true }),
      openSettings: () => void phone.openSettings().catch(() => {}),
    };
  }, [role, view, choice, permission, rows, busy, change, tell, save, client]);

  return <PushContext.Provider value={push}>{children}</PushContext.Provider>;
}

/**
 * Opens what a tapped notification is about, and refreshes the notices when one arrives while the
 * app is open. Lives inside the shell: by then the person is signed in and in their own part of the
 * app, and unsaved changes on the open page are asked about first.
 */
export function PushTaps() {
  const { user } = useSession();
  const { resolution } = useTenant();
  const queryClient = useQueryClient();
  const router = useRouter();
  const guarded = useGuardedAction();
  const [tap, setTap] = useState<PushTap | null>(null);
  const role = isAppRole(user?.role) ? user.role : null;
  const { tenantKey } = resolution;

  useEffect(() => {
    if (!pushPhone) return;
    const stopTaps = pushPhone.onTap(setTap);
    const stopArrivals = pushPhone.onArrive(
      () =>
        void queryClient.invalidateQueries({
          predicate: ({ queryKey }) =>
            queryKey[0] === TENANT_ROOT &&
            queryKey[1] === tenantKey &&
            queryKey.includes('notices'),
        }),
    );
    return () => {
      stopTaps();
      stopArrivals();
    };
  }, [queryClient, tenantKey]);

  useEffect(() => {
    if (!tap || !role) return;
    setTap(null);
    const target = tapTarget(tap.url, role);
    if (!target) return;
    guarded(() => {
      // What the phone was told about is newer than anything read before.
      void queryClient.invalidateQueries({ queryKey: privateQueryKey(tenantKey) });
      if (target === 'list') {
        requestNotificationList();
        router.navigate(ROLE_HOME[role]);
      } else router.navigate(target.href as Href);
    });
  }, [tap, role, tenantKey, queryClient, guarded, router]);

  return null;
}
