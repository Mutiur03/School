/**
 * The "new version" sheets and the blocked screen (state lives in AppUpdateProvider). Mounted once
 * inside the theme, above every screen. Layout, copy and colours follow the approved mockup
 * ("School app new build prompt"):
 *   phone  bottom sheets (shared Dialog): main action 48px full width on top, the other one plain
 *   wider  440px cards, actions right-aligned (outline + main)
 * prompt (blue icon tile, what's new box, facts) → download with progress (pause / resume / retry)
 * → one-time permission explainer with a picture of Android's switch → Android's installer;
 * browser steps for copies that can't install updates themselves; a full-screen block (amber tile,
 * action at the bottom on phones, a centred card on wider screens) for builds below the minimum.
 */
import Constants from 'expo-constants';
import { Image, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { ArrowDownToLine } from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Text } from '@/components/ui/Text';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { useSession } from '@/session/ApiProvider';
import { useTenant } from '@/tenant/TenantProvider';
import { useAppUpdate, type AppUpdate } from './AppUpdateProvider';
import { formatMb, percent, type DownloadState, type LatestApk } from './model';

/** Bar colour per phase: blue moving, grey paused, amber stopped, green done. */
const BAR = {
  downloading: 'bg-blue-600',
  paused: 'bg-slate-400',
  failed: 'bg-amber-600',
  ready: 'bg-emerald-600',
} as const;

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro asset require
const APP_ICON = require('../../../assets/icon.png');

export function progressOf(d: DownloadState, latest: LatestApk) {
  const total = d.phase === 'ready' || d.phase === 'idle' ? (latest.sizeBytes ?? 0) : d.total;
  const written = d.phase === 'ready' ? total : d.phase === 'idle' ? 0 : d.written;
  const pct = d.phase === 'ready' ? 100 : percent(written, total);
  const mb =
    d.phase === 'ready'
      ? total > 0
        ? formatMb(total)
        : ''
      : total > 0
        ? `${formatMb(written).replace(' MB', '')} of ${formatMb(total)}`
        : formatMb(written);
  return { pct, mb, written };
}

/** `thin`: the 4px bar in the strip, menu row and sidebar card; otherwise the 10px sheet bar. */
export function ProgressBar({
  download,
  latest,
  thin,
  className,
}: {
  download: DownloadState;
  latest: LatestApk;
  thin?: boolean;
  className?: string;
}) {
  const { pct } = progressOf(download, latest);
  const color = download.phase === 'idle' ? BAR.downloading : BAR[download.phase];
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      className={cn(
        'overflow-hidden rounded-full',
        thin ? 'h-1 bg-blue-100' : 'h-2.5 bg-slate-200',
        className,
      )}
    >
      <View className={cn('h-full rounded-full', color)} style={{ width: `${pct}%` }} />
    </View>
  );
}

function statusText(d: DownloadState, pct: number) {
  switch (d.phase) {
    case 'failed':
      return `Stopped at ${pct}%`;
    case 'paused':
      return `Paused at ${pct}%`;
    case 'ready':
      return 'Downloaded';
    default:
      return `${pct}%`;
  }
}

function Progress({ download, latest }: { download: DownloadState; latest: LatestApk }) {
  const { pct, mb } = progressOf(download, latest);
  return (
    <View className="gap-2">
      <ProgressBar download={download} latest={latest} />
      <View className="flex-row justify-between">
        <Text
          weight="semibold"
          className={cn(
            'leading-5',
            download.phase === 'failed' && 'text-amber-700',
            download.phase === 'ready' && 'text-emerald-700',
          )}
        >
          {statusText(download, pct)}
        </Text>
        <Text color="mutedForeground" className="leading-5">
          {mb}
        </Text>
      </View>
    </View>
  );
}

type Action = { label: string; onPress: () => void; icon?: LucideIcon };

/**
 * Sheet actions. Phones: the main action 48px full width on top, the other a plain text button
 * under it (the Dialog stacks its footer bottom-up). Wider: outline + main, right-aligned.
 */
function Actions({ primary, secondary }: { primary: Action; secondary: Action }) {
  const mobile = useBreakpoint() === 'mobile';
  return (
    <>
      <Button
        variant={mobile ? 'ghost' : 'outline'}
        label={secondary.label}
        onPress={secondary.onPress}
        className={mobile ? 'w-full' : 'h-11'}
      />
      <Button
        size={mobile ? 'lg' : 'default'}
        icon={mobile ? primary.icon : undefined}
        label={primary.label}
        onPress={primary.onPress}
        className={mobile ? 'w-full' : 'h-11'}
      />
    </>
  );
}

function IconTile() {
  return (
    <View className="h-12 w-12 items-center justify-center rounded-[14px] bg-blue-100">
      <Icon icon={ArrowDownToLine} size={24} rawColor="#1447e6" />
    </View>
  );
}

function Notes({ latest }: { latest: LatestApk }) {
  if (latest.notes.length === 0) return null;
  return (
    <View className="border-border gap-2 rounded-[12px] border px-3.5 py-3">
      <Text weight="semibold" className="text-[13px] leading-[18px]">
        What&apos;s new in build {latest.build}
      </Text>
      {latest.notes.map((n) => (
        <Text key={n} className="leading-5 text-slate-600">
          {n}
        </Text>
      ))}
    </View>
  );
}

function Facts({ items }: { items: string[] }) {
  return (
    <View className="flex-row flex-wrap gap-x-3.5 gap-y-1.5">
      {items.map((t) => (
        <Text key={t} color="mutedForeground" className="text-[13px] leading-[18px]">
          {t}
        </Text>
      ))}
    </View>
  );
}

const BROWSER_STEPS = (build: number) => [
  'Open the finished download from the notification bar.',
  'If Android asks, allow installs from your browser.',
  `Tap Update. The app opens on build ${build}.`,
];

function BrowserSteps({ build }: { build: number }) {
  return (
    <View className="gap-3">
      {BROWSER_STEPS(build).map((text, i) => (
        <View key={text} className="flex-row items-start gap-3">
          <View className="h-[26px] w-[26px] items-center justify-center rounded-full bg-slate-900">
            <Text weight="semibold" className="text-[13px] leading-4 text-white">
              {i + 1}
            </Text>
          </View>
          <Text className="flex-1 pt-0.5 text-[15px] leading-[22px]">{text}</Text>
        </View>
      ))}
    </View>
  );
}

/** What Android's "Install unknown apps" screen shows: this app with its switch turned on. */
function PermissionPicture() {
  const appName = Constants.expoConfig?.name ?? 'School Dashboard';
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="border-border flex-row items-center gap-3 rounded-[12px] border bg-slate-50 px-3.5 py-3"
    >
      <Image
        source={APP_ICON}
        accessibilityIgnoresInvertColors
        style={{ width: 36, height: 36, borderRadius: 10 }}
      />
      <View className="flex-1">
        <Text weight="semibold" className="leading-5">
          Allow from this source
        </Text>
        <Text size="xs" color="mutedForeground" className="leading-4" numberOfLines={1}>
          {appName}
        </Text>
      </View>
      <View className="h-6 w-10 items-end justify-center rounded-full bg-blue-600 px-[3px]">
        <View className="h-[18px] w-[18px] rounded-full bg-white" />
      </View>
    </View>
  );
}

const DOWNLOAD_COPY = {
  downloading: ['Downloading the new version', 'You can keep using the app while it downloads.'],
  paused: ['Download paused', 'It carries on from where it stopped.'],
  failed: ['Download stopped', ''],
  ready: [
    'New version downloaded',
    'Install it over this one. Your sign-in and school stay as they are.',
  ],
} as const;

export function AppUpdateOverlay() {
  const u = useAppUpdate();
  if (u.offer.kind === 'none') return null;
  const latest = u.offer.latest;
  const size = latest.sizeBytes ? formatMb(latest.sizeBytes) : null;
  const d = u.download;
  const phase = d.phase === 'idle' ? 'downloading' : d.phase;
  const [dlTitle, dlBodyFixed] = DOWNLOAD_COPY[phase];
  const dlBody =
    phase === 'failed'
      ? `The internet connection dropped. Try again and it carries on from ${formatMb(progressOf(d, latest).written)}.`
      : dlBodyFixed;
  const dlActions: Record<typeof phase, { primary: Action; secondary: Action }> = {
    downloading: {
      primary: { label: 'Keep using the app', onPress: u.close },
      secondary: { label: 'Pause', onPress: u.pause },
    },
    paused: {
      primary: { label: 'Resume', onPress: u.start },
      secondary: { label: 'Cancel download', onPress: u.cancel },
    },
    failed: {
      primary: { label: 'Try again', onPress: u.start },
      secondary: { label: 'Close', onPress: u.close },
    },
    ready: {
      primary: { label: 'Install now', onPress: u.install },
      secondary: { label: 'Later', onPress: u.close },
    },
  };

  return (
    <>
      {u.offer.kind === 'blocked' ? <BlockedScreen u={u} latest={latest} /> : null}

      <Dialog
        open={u.view === 'prompt'}
        onClose={u.later}
        size="md"
        leading={<IconTile />}
        title="A new version of the app is ready"
        description="This copy no longer gets automatic updates. Install the new version to keep getting fixes and new features."
        footer={
          <Actions
            primary={{ label: 'Download new version', onPress: u.start, icon: ArrowDownToLine }}
            secondary={{ label: 'Later', onPress: u.later }}
          />
        }
      >
        <Notes latest={latest} />
        <Facts
          items={[
            u.offer.yourBuild ? `You have build ${u.offer.yourBuild}` : 'You have an older build',
            ...(size ? [`Download ${size}`] : []),
            'You stay signed in',
          ]}
        />
      </Dialog>

      <Dialog
        open={u.view === 'download' && d.phase !== 'idle'}
        onClose={u.close}
        size="md"
        title={dlTitle}
        description={dlBody}
        footer={<Actions {...dlActions[phase]} />}
      >
        <Progress download={d} latest={latest} />
      </Dialog>

      <Dialog
        open={u.view === 'permission'}
        onClose={u.close}
        size="md"
        title="Allow this app to install updates"
        description="Android asks once. On the next screen, turn on Allow from this source, then go back. The update starts on its own."
        footer={
          <Actions
            primary={{ label: 'Continue', onPress: u.confirmInstall }}
            secondary={{ label: 'Not now', onPress: u.close }}
          />
        }
      >
        <PermissionPicture />
      </Dialog>

      <Dialog
        open={u.view === 'browser'}
        onClose={u.close}
        size="md"
        title="Downloading in your browser"
        description="This copy can't install updates itself. When the download finishes, install it over this one. Your sign-in and school stay as they are."
        footer={
          <Actions
            primary={{ label: 'Got it', onPress: u.close }}
            secondary={{ label: 'Download again', onPress: u.openInBrowser }}
          />
        }
      >
        <BrowserSteps build={latest.build} />
      </Dialog>
    </>
  );
}

/**
 * Covers the app when this build is below the minimum: nothing else works until it is updated.
 * Phones: full screen, the message centred in the space above, the action and who is signed in
 * at the bottom. Wider: a 460px card in the middle of a light grey page.
 */
function BlockedScreen({ u, latest }: { u: AppUpdate; latest: LatestApk }) {
  const insets = useSafeAreaInsets();
  const mobile = useBreakpoint() === 'mobile';
  const session = useSession();
  const { branding } = useTenant();
  const size = latest.sizeBytes ? formatMb(latest.sizeBytes) : null;
  const self = u.offer.kind !== 'none' && u.offer.selfInstall;
  const d = u.download;
  const yourBuild = u.offer.kind !== 'none' ? u.offer.yourBuild : null;

  let label = size ? `Download build ${latest.build} · ${size}` : `Download build ${latest.build}`;
  let onPress = self ? u.start : u.openInBrowser;
  const busy = self && d.phase === 'downloading';
  if (busy) label = 'Downloading…';
  else if (self && d.phase === 'paused') label = 'Resume';
  else if (self && d.phase === 'failed') label = 'Try again';
  else if (self && d.phase === 'ready') {
    label = 'Install now';
    onPress = u.install;
  }

  const name = session.user?.name ?? session.user?.username ?? session.user?.email;
  const school = branding.shortName ?? branding.displayName;
  const who = name ? `Signed in as ${name}${school ? ` at ${school}` : ''}` : null;

  const tile = (
    <View
      className={cn(
        'items-center justify-center rounded-[18px] bg-amber-100',
        mobile ? 'h-16 w-16' : 'h-[60px] w-[60px]',
      )}
    >
      <Icon icon={ArrowDownToLine} size={mobile ? 30 : 28} rawColor="#973c00" />
    </View>
  );
  const message = (
    <>
      {tile}
      <View className="gap-2">
        <Text weight="semibold" accessibilityRole="header" className="text-[26px] leading-8">
          Update the app to keep using it
        </Text>
        <Text className="text-base leading-6 text-slate-600">
          {yourBuild ? `Build ${yourBuild}` : 'This build'} no longer works with your school&apos;s
          server. Install build {latest.build} to carry on. Your sign-in and school stay as they
          are.
        </Text>
      </View>
      {self && d.phase !== 'idle' ? <Progress download={d} latest={latest} /> : null}
      {!self ? (
        <View className="border-border rounded-[12px] border p-4">
          <BrowserSteps build={latest.build} />
        </View>
      ) : null}
    </>
  );
  const action = (
    <View className="gap-2.5">
      <Button
        size="lg"
        label={label}
        onPress={onPress}
        disabled={busy}
        className={cn('h-[52px] w-full', busy && 'bg-slate-500 opacity-100')}
      />
      {self && d.phase === 'paused' ? (
        <Button variant="ghost" label="Cancel download" onPress={u.cancel} className="w-full" />
      ) : null}
      {who ? (
        <Text color="mutedForeground" className="text-center text-[13px] leading-[18px]">
          {who}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View
      accessibilityViewIsModal
      className={cn('absolute inset-0 z-50', mobile ? 'bg-background' : 'bg-slate-50')}
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
    >
      {mobile ? (
        <View className="flex-1 px-6 pb-7">
          <ScrollView className="flex-1" contentContainerClassName="flex-grow justify-center py-6">
            <View className="gap-[18px]">{message}</View>
          </ScrollView>
          {action}
        </View>
      ) : (
        <ScrollView contentContainerClassName="flex-grow items-center justify-center p-6">
          <View className="border-border bg-card w-full max-w-[460px] gap-[18px] rounded-[20px] border p-8">
            {message}
            {action}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
