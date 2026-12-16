/**
 * "New version" of the app (Android only): when a newer binary is out than the one installed, the
 * app offers it, downloads it with progress and hands it to Android's installer. OTA updates
 * (expo-updates) can't do this: they only reach binaries with the same runtime version.
 *
 * On launch and when the app comes back to the foreground (at most hourly), the updates server is
 * asked what's newest (model.ts). A soft offer opens the prompt once per build (Later: again after
 * 3 days); the account button keeps a dot and the account menu a row until the new build is
 * installed. A block (build below minSupported, raised by hand in CI) covers the whole app.
 *
 * Lives above the school/tenant tree, so a download carries on while switching school; the UI is
 * AppUpdateOverlay, inside the theme. Web, iOS and dev builds get no offer.
 */
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Linking, Platform, AppState } from 'react-native';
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
import { deviceStore } from '@/lib/storage/device-store';
import { bytesOnDisk, deleteApks, installApk, startApkDownload, type ApkDownload } from './apk';
import {
  IDLE,
  NO_OFFER,
  SNOOZE_MS,
  appVersionUrl,
  decideOffer,
  parseAppVersion,
  parseSnooze,
  shouldPrompt,
  stateFromDisk,
  type DownloadState,
  type UpdateOffer,
} from './model';

/** Why the prompt is off on this binary (null: on). Shown in the account menu footer. */
const OFF_REASON =
  Platform.OS !== 'android'
    ? 'not android'
    : !Updates.isEnabled
      ? 'expo-updates off'
      : !Updates.runtimeVersion
        ? 'no runtime version'
        : !Updates.channel
          ? 'no channel'
          : null;
const ENABLED = OFF_REASON === null;
const FALLBACK_MANIFEST_URL = 'https://expo-updates.mutiurrahman.com/manifest';
const RECHECK_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

const KEY_SNOOZE = 'app-update.snooze';
const KEY_LAST = 'app-update.last';
const KEY_EXPLAINED = 'app-update.install-explained';

/** Which dialog shows (null: none; the download keeps going behind the app). */
export type UpdateView = 'prompt' | 'download' | 'permission' | 'browser' | null;

export interface AppUpdate {
  offer: UpdateOffer;
  download: DownloadState;
  view: UpdateView;
  /** Opens what fits now: the prompt, the progress, the install step or the browser help. */
  open: () => void;
  later: () => void;
  close: () => void;
  start: () => void;
  pause: () => void;
  cancel: () => void;
  install: () => void;
  /** Permission explainer: Continue. */
  confirmInstall: () => void;
  openInBrowser: () => void;
  /** One line for the account menu footer: why there is (not) an offer. */
  status: string;
}

const noop = () => {};
const DISABLED: AppUpdate = {
  offer: NO_OFFER,
  download: IDLE,
  view: null,
  open: noop,
  later: noop,
  close: noop,
  start: noop,
  pause: noop,
  cancel: noop,
  install: noop,
  confirmInstall: noop,
  openInBrowser: noop,
  status: `update prompt off: ${OFF_REASON ?? 'unknown'}`,
};

const Ctx = createContext<AppUpdate>(DISABLED);

const buildLabel = () =>
  `build ${Constants.expoConfig?.android?.versionCode ?? '?'} · ${Updates.channel} · ${(Updates.runtimeVersion ?? '').slice(0, 8)}`;

export const useAppUpdate = () => useContext(Ctx);

async function fetchInfo(): Promise<unknown> {
  const manifestUrl =
    (Constants.expoConfig?.updates?.url as string | undefined) ?? FALLBACK_MANIFEST_URL;
  const url = appVersionUrl(manifestUrl, Updates.channel ?? '', Updates.runtimeVersion ?? '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`app-version ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function AppUpdateProvider({ children }: { children: ReactNode }) {
  if (!ENABLED) return <Ctx.Provider value={DISABLED}>{children}</Ctx.Provider>;
  return <EnabledProvider>{children}</EnabledProvider>;
}

function EnabledProvider({ children }: { children: ReactNode }) {
  const [offer, setOffer] = useState<UpdateOffer>(NO_OFFER);
  const [download, setDownload] = useState<DownloadState>(IDLE);
  const [view, setView] = useState<UpdateView>(null);
  const [checkStatus, setCheckStatus] = useState('checking');
  const task = useRef<ApkDownload | null>(null);
  const lastCheck = useRef(0);
  const prompted = useRef<number | null>(null);
  const offerRef = useRef(offer);
  offerRef.current = offer;

  const check = useCallback(async () => {
    lastCheck.current = Date.now();
    let info = null;
    try {
      info = parseAppVersion(await fetchInfo());
      if (info) void deviceStore.setItem(KEY_LAST, JSON.stringify(info)).catch(() => {});
    } catch (e) {
      setCheckStatus(`check failed: ${e instanceof Error ? e.message : String(e)}`);
      // Offline or server down: only a block seen before stays (it may not be lifted yet).
      let last = null;
      try {
        last = parseAppVersion(JSON.parse((await deviceStore.getItem(KEY_LAST)) ?? 'null'));
      } catch {
        // Nothing saved, or unreadable.
      }
      if (decideOffer(last, Updates.runtimeVersion).kind === 'blocked') info = last;
      else return;
    }
    const next = decideOffer(info, Updates.runtimeVersion);
    setOffer(next);
    setCheckStatus(
      info
        ? `check ok: server latest ${info.latest?.build ?? 'none'}, yours ${info.yours?.build ?? 'not recorded'}, ${next.kind}`
        : 'check failed: bad response',
    );
    if (next.kind === 'none') {
      // Installed (or nothing to offer): drop any downloaded APK.
      if (!task.current) deleteApks();
      setDownload(IDLE);
      setView(null);
      return;
    }
    deleteApks(next.latest.build);
    if (!task.current) {
      setDownload(stateFromDisk(bytesOnDisk(next.latest.build), next.latest.sizeBytes));
    }
    if (prompted.current === next.latest.build) return;
    const snooze = parseSnooze(await deviceStore.getItem(KEY_SNOOZE).catch(() => null));
    if (shouldPrompt(next, snooze, Date.now())) {
      prompted.current = next.latest.build;
      setView((v) => v ?? 'prompt');
    }
  }, []);

  useEffect(() => {
    void check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - lastCheck.current > RECHECK_MS) void check();
    });
    return () => {
      sub.remove();
      task.current?.pause();
    };
  }, [check]);

  const value = useMemo<AppUpdate>(() => {
    const latest = offer.kind === 'none' ? null : offer.latest;

    const start = () => {
      if (!latest || task.current) return;
      if (offer.kind !== 'none' && !offer.selfInstall) {
        void Linking.openURL(latest.url);
        setView('browser');
        return;
      }
      setView((v) => (v === null ? null : 'download'));
      setDownload((d) =>
        d.phase === 'paused' || d.phase === 'failed'
          ? { ...d, phase: 'downloading' }
          : { phase: 'downloading', written: 0, total: latest.sizeBytes ?? 0 },
      );
      const dl = startApkDownload({
        url: latest.url,
        build: latest.build,
        sizeBytes: latest.sizeBytes,
        onProgress: (written, total) =>
          setDownload((d) =>
            d.phase === 'downloading' ? { phase: 'downloading', written, total } : d,
          ),
      });
      task.current = dl;
      dl.done.then(
        (result) => {
          if (task.current !== dl) return;
          task.current = null;
          if (result === 'done') setDownload({ phase: 'ready' });
          else {
            const written = bytesOnDisk(latest.build);
            setDownload({ phase: 'paused', written, total: latest.sizeBytes ?? 0 });
          }
        },
        () => {
          if (task.current !== dl) return;
          task.current = null;
          setDownload({
            phase: 'failed',
            written: bytesOnDisk(latest.build),
            total: latest.sizeBytes ?? 0,
          });
        },
      );
    };

    const launchInstaller = () => {
      if (!latest) return;
      void installApk(latest.build).then((ok) => {
        if (!ok) setDownload(IDLE);
      });
      setView(null);
    };

    return {
      offer,
      download,
      view,
      open: () => {
        if (!latest) return;
        if (offer.kind === 'blocked') return;
        setView(download.phase === 'idle' ? 'prompt' : 'download');
      },
      later: () => {
        setView(null);
        if (latest) {
          const snooze = { build: latest.build, until: Date.now() + SNOOZE_MS };
          void deviceStore.setItem(KEY_SNOOZE, JSON.stringify(snooze)).catch(() => {});
        }
      },
      close: () => setView(null),
      start: () => {
        setView(offer.kind === 'blocked' ? null : 'download');
        start();
      },
      pause: () => task.current?.pause(),
      cancel: () => {
        const dl = task.current;
        task.current = null;
        dl?.cancel();
        if (!dl && latest) deleteApks();
        setDownload(IDLE);
        setView(null);
      },
      install: () => {
        void deviceStore
          .getItem(KEY_EXPLAINED)
          .catch(() => null)
          .then((explained) => {
            if (explained) launchInstaller();
            else setView('permission');
          });
      },
      confirmInstall: () => {
        void deviceStore.setItem(KEY_EXPLAINED, '1').catch(() => {});
        launchInstaller();
      },
      openInBrowser: () => {
        if (latest) void Linking.openURL(latest.url);
      },
      status: `${buildLabel()} · ${checkStatus}`,
    };
  }, [offer, download, view, checkStatus]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
