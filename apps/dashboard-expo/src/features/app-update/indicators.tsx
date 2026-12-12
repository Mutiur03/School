/**
 * Where a new version stays visible after Later: a dot on the account button, a row at the top of
 * the account menu, a strip under the phone navbar while it downloads, and a card above the
 * sidebar's account row on laptops. All render nothing when there is no offer (web, iOS, current).
 */
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Download } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { ProgressBar, progressOf } from './AppUpdateOverlay';
import { useAppUpdate, type AppUpdate } from './AppUpdateProvider';
import { formatMb } from './model';

/** True while a soft offer stands: the account button gets a dot. */
export function useUpdateDot(): boolean {
  return useAppUpdate().offer.kind === 'soft';
}

export function UpdateDot({ className }: { className?: string }) {
  return (
    <View
      pointerEvents="none"
      className={cn(
        'border-background absolute h-2.5 w-2.5 rounded-full border-2 bg-blue-600',
        className,
      )}
    />
  );
}

function copy(u: AppUpdate) {
  if (u.offer.kind === 'none') return null;
  const latest = u.offer.latest;
  const size = latest.sizeBytes ? formatMb(latest.sizeBytes) : null;
  const d = u.download;
  const { pct, mb } = progressOf(d, latest);
  if (d.phase === 'ready') {
    return {
      latest,
      row: ['Install new version', `Build ${latest.build} is downloaded`],
      strip: ['New version downloaded', 'Install'],
      card: ['New version downloaded', `Build ${latest.build} is ready to install.`, 'Install now'],
      act: u.install,
    };
  }
  if (d.phase === 'idle') {
    const sub = size ? `Build ${latest.build} · ${size}` : `Build ${latest.build}`;
    return {
      latest,
      row: ['Download new version', sub],
      strip: null,
      card: [
        'New version ready',
        `Build ${latest.build}. This copy gets no more updates.`,
        size ? `Download · ${size}` : 'Download',
      ],
      act: u.start,
    };
  }
  const verb =
    d.phase === 'paused' ? 'Download paused' : d.phase === 'failed' ? 'Download stopped' : null;
  return {
    latest,
    row: [verb ?? 'Downloading new version', `${pct}% · ${mb}`],
    strip: [verb ? `${verb} · ${pct}%` : `Downloading new version · ${pct}%`, 'Show'],
    card: [
      verb ?? `Downloading · ${pct}%`,
      `${mb}. Keep working meanwhile.`,
      verb ? (d.phase === 'paused' ? 'Resume' : 'Try again') : 'Show progress',
    ],
    act: u.open,
    cardAct: verb ? u.start : u.open,
  };
}

/** Top row of the account menu. `onDone` closes the menu first. */
export function UpdateMenuRow({ onDone }: { onDone: () => void }) {
  const u = useAppUpdate();
  const c = u.offer.kind === 'soft' ? copy(u) : null;
  if (!c) return null;
  const [title, sub] = c.row;
  return (
    <Pressable
      testID="user-menu-app-update"
      accessibilityRole="menuitem"
      accessibilityLabel={`${title}, ${sub}`}
      onPress={() => {
        onDone();
        c.act();
      }}
      className="mb-1 flex-row items-center gap-3 rounded-md bg-blue-50 px-2 py-2 active:opacity-80"
    >
      <View className="h-8 w-8 items-center justify-center rounded-full bg-blue-600">
        <Icon icon={Download} size={16} rawColor="#ffffff" />
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <Text size="sm" weight="semibold" color="popoverForeground" numberOfLines={1}>
          {title}
        </Text>
        <Text size="xs" color="mutedForeground" numberOfLines={1}>
          {sub}
        </Text>
        {u.download.phase !== 'idle' && u.download.phase !== 'ready' ? (
          <ProgressBar download={u.download} latest={c.latest} className="h-1" />
        ) : null}
      </View>
    </Pressable>
  );
}

/** Phone: thin strip under the navbar while a download runs, is paused, or waits to install. */
export function UpdateStrip() {
  const u = useAppUpdate();
  const c = u.offer.kind === 'soft' ? copy(u) : null;
  if (!c?.strip) return null;
  const [text, action] = c.strip;
  return (
    <View className="border-border bg-card border-b">
      <Pressable
        testID="app-update-strip"
        accessibilityRole="button"
        accessibilityLabel={`${text}. ${action}`}
        onPress={c.act}
        className="h-10 flex-row items-center gap-2 px-4"
      >
        <Icon icon={Download} size={16} rawColor="#155dfc" />
        <Text size="sm" weight="medium" className="flex-1" numberOfLines={1}>
          {text}
        </Text>
        <Text size="sm" weight="semibold" className="text-blue-600">
          {action}
        </Text>
      </Pressable>
      {u.download.phase !== 'ready' ? (
        <ProgressBar download={u.download} latest={c.latest} className="h-0.5 rounded-none" />
      ) : null}
    </View>
  );
}

/** Laptop sidebar: card above the account row. Hidden when the sidebar is collapsed to the rail. */
export function UpdateSidebarCard() {
  const u = useAppUpdate();
  const c = u.offer.kind === 'soft' ? copy(u) : null;
  if (!c) return null;
  const [title, sub, button] = c.card;
  const act = 'cardAct' in c ? c.cardAct : c.act;
  return (
    <View testID="app-update-card" className="mx-1 mb-2 gap-2 rounded-lg bg-blue-50 p-3">
      <Text size="sm" weight="semibold" numberOfLines={1}>
        {title}
      </Text>
      <Text size="xs" color="mutedForeground" numberOfLines={2}>
        {sub}
      </Text>
      {u.download.phase !== 'idle' && u.download.phase !== 'ready' ? (
        <ProgressBar download={u.download} latest={c.latest} className="h-1" />
      ) : null}
      <Button size="sm" label={button} onPress={act} />
    </View>
  );
}
