/**
 * Where a new version stays visible after Later: a dot on the account button, a row at the top of
 * the account menu, a strip under the phone navbar while it downloads, and a card above the
 * sidebar's account row on laptops. All render nothing when there is no offer (web, iOS, current).
 */
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ArrowDownToLine } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { ProgressBar, progressOf } from './AppUpdateOverlay';
import { useAppUpdate, type AppUpdate } from './AppUpdateProvider';
import { formatMb } from './model';

/** True while a soft offer stands: the account button gets a dot. */
export function useUpdateDot(): boolean {
  return useAppUpdate().offer.kind === 'soft';
}

/** 11px blue dot with a white ring, on the avatar's top-right edge. */
export function UpdateDot({ className }: { className?: string }) {
  return (
    <View
      pointerEvents="none"
      className={cn(
        'absolute -right-px top-px h-[11px] w-[11px] rounded-full border-2 border-white bg-blue-600',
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

/**
 * Top row of the account menu. `onDone` closes the menu first. Phone sheet: a 64px bordered row
 * with a blue icon tile; tablet/laptop dropdown (`compact`): a 56px row with a plain icon.
 */
export function UpdateMenuRow({ onDone, compact }: { onDone: () => void; compact?: boolean }) {
  const u = useAppUpdate();
  const c = u.offer.kind === 'soft' ? copy(u) : null;
  if (!c) return null;
  const [title, sub] = c.row;
  const moving = u.download.phase !== 'idle' && u.download.phase !== 'ready';
  return (
    <Pressable
      testID="user-menu-app-update"
      accessibilityRole="menuitem"
      accessibilityLabel={`${title}, ${sub}`}
      onPress={() => {
        onDone();
        c.act();
      }}
      className={cn(
        'mb-1.5 flex-row items-center bg-blue-50 active:opacity-80',
        compact
          ? 'min-h-14 gap-2.5 rounded-[10px] px-2.5 py-2'
          : 'min-h-16 gap-3 rounded-[12px] border border-blue-200 px-3 py-2.5',
      )}
    >
      {compact ? (
        <Icon icon={ArrowDownToLine} size={18} rawColor="#1447e6" />
      ) : (
        <View className="h-9 w-9 items-center justify-center rounded-[10px] bg-blue-100">
          <Icon icon={ArrowDownToLine} size={18} rawColor="#1447e6" />
        </View>
      )}
      <View className="min-w-0 flex-1 gap-1">
        <Text
          weight="semibold"
          color="popoverForeground"
          numberOfLines={1}
          className={compact ? 'leading-5' : 'text-[15px] leading-5'}
        >
          {title}
        </Text>
        <Text
          numberOfLines={1}
          className={cn(
            'text-blue-800',
            compact ? 'text-xs leading-4' : 'text-[13px] leading-[18px]',
          )}
        >
          {sub}
        </Text>
        {moving ? <ProgressBar thin download={u.download} latest={c.latest} /> : null}
      </View>
    </Pressable>
  );
}

/** Phone: strip under the navbar once a download has started, until it is installed. */
export function UpdateStrip() {
  const u = useAppUpdate();
  const c = u.offer.kind === 'soft' ? copy(u) : null;
  if (!c?.strip) return null;
  const [text, action] = c.strip;
  return (
    <Pressable
      testID="app-update-strip"
      accessibilityRole="button"
      accessibilityLabel={`${text}. ${action}`}
      onPress={c.act}
      className="gap-1.5 border-b border-blue-200 bg-blue-50 px-3.5 pb-2.5 pt-2 active:opacity-80"
    >
      <View className="flex-row items-center gap-2">
        <Text
          weight="semibold"
          numberOfLines={1}
          className="flex-1 text-[13px] leading-[18px] text-slate-900"
        >
          {text}
        </Text>
        <Text weight="semibold" className="text-[13px] leading-[18px] text-blue-800">
          {action}
        </Text>
      </View>
      {u.download.phase !== 'ready' ? (
        <ProgressBar thin download={u.download} latest={c.latest} />
      ) : null}
    </Pressable>
  );
}

/** Laptop sidebar: card above the account row. Hidden when the sidebar is collapsed to the rail. */
export function UpdateSidebarCard() {
  const u = useAppUpdate();
  const c = u.offer.kind === 'soft' ? copy(u) : null;
  if (!c) return null;
  const [title, sub, button] = c.card;
  const act = 'cardAct' in c ? c.cardAct : c.act;
  const moving = u.download.phase !== 'idle' && u.download.phase !== 'ready';
  return (
    <View
      testID="app-update-card"
      className="mx-2.5 mb-2.5 gap-2 rounded-[12px] border border-blue-200 bg-blue-50 p-3"
    >
      <View className="flex-row items-center gap-2">
        <View className="h-2 w-2 rounded-full bg-blue-600" />
        <Text weight="semibold" numberOfLines={1} className="flex-1 leading-5">
          {title}
        </Text>
      </View>
      <Text numberOfLines={2} className="text-[13px] leading-[18px] text-blue-800">
        {sub}
      </Text>
      {moving ? <ProgressBar thin download={u.download} latest={c.latest} /> : null}
      <Button size="sm" label={button} onPress={act} className="h-[38px] rounded-[10px]" />
    </View>
  );
}
