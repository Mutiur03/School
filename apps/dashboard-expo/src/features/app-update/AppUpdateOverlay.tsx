/**
 * The "new version" dialogs and the blocked screen (state lives in AppUpdateProvider). Mounted once
 * inside the theme, above every screen. Copy and states follow the approved mockup ("School app new
 * build prompt"): prompt → download with progress (pause / resume / retry) → one-time permission
 * explainer → Android's installer; browser help for copies that can't install updates themselves;
 * a full-screen block for builds below the minimum.
 */
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { ScrollView } from '@/components/ui/ScrollView';
import { Download, ExternalLink, ShieldCheck, Smartphone } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { useAppUpdate, type AppUpdate } from './AppUpdateProvider';
import { formatMb, percent, type DownloadState, type LatestApk } from './model';

/** Bar colour per phase: blue moving, grey paused, amber stopped, green done. */
const BAR = {
  downloading: 'bg-blue-600',
  paused: 'bg-slate-400',
  failed: 'bg-amber-600',
  ready: 'bg-emerald-600',
} as const;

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

export function ProgressBar({
  download,
  latest,
  className,
}: {
  download: DownloadState;
  latest: LatestApk;
  className?: string;
}) {
  const { pct } = progressOf(download, latest);
  const color = download.phase === 'idle' ? BAR.downloading : BAR[download.phase];
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      className={cn('h-2 overflow-hidden rounded-full bg-slate-200', className)}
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

function Progress({ u, latest }: { u: AppUpdate; latest: LatestApk }) {
  const { pct, mb } = progressOf(u.download, latest);
  return (
    <View className="gap-2">
      <ProgressBar download={u.download} latest={latest} />
      <View className="flex-row justify-between">
        <Text
          size="sm"
          weight="medium"
          className={cn(
            u.download.phase === 'failed' && 'text-amber-700',
            u.download.phase === 'ready' && 'text-emerald-700',
          )}
        >
          {statusText(u.download, pct)}
        </Text>
        <Text size="sm" color="mutedForeground">
          {mb}
        </Text>
      </View>
    </View>
  );
}

function Fact({ text }: { text: string }) {
  return (
    <View className="flex-row items-center gap-2">
      <View className="h-1.5 w-1.5 rounded-full bg-slate-400" />
      <Text size="sm" color="mutedForeground">
        {text}
      </Text>
    </View>
  );
}

function Notes({ latest }: { latest: LatestApk }) {
  if (latest.notes.length === 0) return null;
  return (
    <View className="gap-2">
      <Text size="sm" weight="semibold">
        What&apos;s new in build {latest.build}
      </Text>
      {latest.notes.map((n) => (
        <View key={n} className="flex-row gap-2">
          <Text size="sm" color="primary">
            •
          </Text>
          <Text size="sm" className="flex-1">
            {n}
          </Text>
        </View>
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
          <View className="bg-foreground h-6 w-6 items-center justify-center rounded-full">
            <Text size="xs" weight="semibold" color="background">
              {i + 1}
            </Text>
          </View>
          <Text size="sm" className="flex-1 pt-0.5">
            {text}
          </Text>
        </View>
      ))}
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

  return (
    <>
      {u.offer.kind === 'blocked' ? <BlockedScreen u={u} latest={latest} /> : null}

      <Dialog
        open={u.view === 'prompt'}
        onClose={u.later}
        size="md"
        title="A new version of the app is ready"
        footer={
          <>
            <Button variant="outline" label="Later" onPress={u.later} />
            <Button
              icon={u.offer.selfInstall ? Download : ExternalLink}
              label="Download new version"
              onPress={u.start}
            />
          </>
        }
      >
        <Text size="sm" color="mutedForeground">
          This copy no longer gets automatic updates. Install the new version to keep getting fixes
          and new features.
        </Text>
        <Notes latest={latest} />
        <View className="gap-1.5">
          <Fact
            text={
              u.offer.yourBuild ? `You have build ${u.offer.yourBuild}` : 'You have an older build'
            }
          />
          {size ? <Fact text={`Download ${size}`} /> : null}
          <Fact text="You stay signed in" />
        </View>
      </Dialog>

      <Dialog
        open={u.view === 'download' && d.phase !== 'idle'}
        onClose={u.close}
        size="md"
        title={dlTitle}
        footer={
          phase === 'downloading' ? (
            <>
              <Button variant="outline" label="Pause" onPress={u.pause} />
              <Button label="Keep using the app" onPress={u.close} />
            </>
          ) : phase === 'paused' ? (
            <>
              <Button variant="outline" label="Cancel download" onPress={u.cancel} />
              <Button label="Resume" onPress={u.start} />
            </>
          ) : phase === 'failed' ? (
            <>
              <Button variant="outline" label="Close" onPress={u.close} />
              <Button label="Try again" onPress={u.start} />
            </>
          ) : (
            <>
              <Button variant="outline" label="Later" onPress={u.close} />
              <Button label="Install now" onPress={u.install} />
            </>
          )
        }
      >
        <Text size="sm" color="mutedForeground">
          {dlBody}
        </Text>
        <Progress u={u} latest={latest} />
      </Dialog>

      <Dialog
        open={u.view === 'permission'}
        onClose={u.close}
        size="md"
        title="Allow this app to install updates"
        footer={
          <>
            <Button variant="outline" label="Not now" onPress={u.close} />
            <Button label="Continue" onPress={u.confirmInstall} />
          </>
        }
      >
        <View className="flex-row items-start gap-3">
          <Icon icon={ShieldCheck} size={20} color="primary" />
          <Text size="sm" className="flex-1">
            Android asks once. On the next screen, turn on Allow from this source, then go back. The
            update starts on its own.
          </Text>
        </View>
      </Dialog>

      <Dialog
        open={u.view === 'browser'}
        onClose={u.close}
        size="md"
        title="Downloading in your browser"
        footer={
          <>
            <Button variant="outline" label="Download again" onPress={u.openInBrowser} />
            <Button label="Got it" onPress={u.close} />
          </>
        }
      >
        <Text size="sm" color="mutedForeground">
          This copy can&apos;t install updates itself. When the download finishes, install it over
          this one. Your sign-in and school stay as they are.
        </Text>
        <BrowserSteps build={latest.build} />
      </Dialog>
    </>
  );
}

/** Covers the app when this build is below the minimum: nothing else works until it is updated. */
function BlockedScreen({ u, latest }: { u: AppUpdate; latest: LatestApk }) {
  const insets = useSafeAreaInsets();
  const size = latest.sizeBytes ? formatMb(latest.sizeBytes) : null;
  const self = u.offer.kind !== 'none' && u.offer.selfInstall;
  const d = u.download;
  const yourBuild = u.offer.kind !== 'none' ? u.offer.yourBuild : null;
  let label = size ? `Download build ${latest.build} · ${size}` : `Download build ${latest.build}`;
  let onPress = u.start;
  if (self && d.phase === 'downloading') {
    label = 'Pause';
    onPress = u.pause;
  } else if (self && (d.phase === 'paused' || d.phase === 'failed')) {
    label = d.phase === 'paused' ? 'Resume' : 'Try again';
  } else if (self && d.phase === 'ready') {
    label = 'Install now';
    onPress = u.install;
  } else if (!self) {
    onPress = u.openInBrowser;
  }

  return (
    <View
      accessibilityViewIsModal
      className="bg-background absolute inset-0 z-50"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
    >
      <ScrollView contentContainerClassName="flex-grow items-center justify-center px-6 py-10">
        <View className="w-full max-w-md items-center gap-5">
          <View className="h-14 w-14 items-center justify-center rounded-2xl bg-blue-50">
            <Icon icon={Smartphone} size={26} rawColor="#155dfc" />
          </View>
          <View className="items-center gap-2">
            <Text size="xl" weight="semibold" accessibilityRole="header" className="text-center">
              Update the app to keep using it
            </Text>
            <Text size="sm" color="mutedForeground" className="text-center">
              {yourBuild ? `Build ${yourBuild}` : 'This build'} no longer works with your
              school&apos;s server. Install build {latest.build} to carry on. Your sign-in and
              school stay as they are.
            </Text>
          </View>
          {self && d.phase !== 'idle' ? (
            <View className="w-full">
              <Progress u={u} latest={latest} />
            </View>
          ) : null}
          <View className="w-full gap-2">
            <Button
              size="lg"
              icon={d.phase === 'ready' || !self ? undefined : Download}
              label={label}
              onPress={onPress}
            />
            {self && d.phase === 'paused' ? (
              <Button variant="ghost" label="Cancel download" onPress={u.cancel} />
            ) : null}
          </View>
          {!self ? (
            <View className="border-border w-full gap-3 rounded-xl border p-4">
              <BrowserSteps build={latest.build} />
            </View>
          ) : null}
          <Notes latest={latest} />
        </View>
      </ScrollView>
    </View>
  );
}
