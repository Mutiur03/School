/** Saving / saved / save-failed line above today's attendance (phone, tablet and laptop). */
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { AlertTriangle, CheckCircle2, Loader2, WifiOff } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';

export type AttendanceNotice = { tone: 'ok' | 'warn' | 'error'; text: string; offline?: boolean };

export function NoticeBanner({
  saving,
  notice,
  showRetry,
  canSave,
  onRetry,
}: {
  saving: boolean;
  notice: AttendanceNotice | null;
  showRetry: boolean;
  canSave: boolean;
  onRetry: () => void;
}) {
  if (saving)
    return (
      <View className="flex-row items-center gap-2.5 rounded-xl bg-slate-100 px-3.5 py-3">
        <Icon icon={Loader2} size={18} color="mutedForeground" />
        <Text size="sm">Saving and texting guardians…</Text>
      </View>
    );
  if (!notice) return null;
  return (
    <View
      testID="att-notice"
      accessibilityLiveRegion="polite"
      className={cn(
        'flex-row items-center gap-2.5 rounded-xl border px-3.5 py-3',
        notice.tone === 'ok' && 'border-emerald-200 bg-emerald-50',
        notice.tone === 'warn' && 'border-amber-200 bg-amber-50',
        notice.tone === 'error' && 'border-red-200 bg-red-50',
      )}
    >
      <Icon
        icon={
          notice.tone === 'ok' ? CheckCircle2 : notice.tone === 'warn' ? AlertTriangle : WifiOff
        }
        size={18}
        rawColor={notice.tone === 'ok' ? '#007a55' : notice.tone === 'warn' ? '#bb4d00' : '#c10007'}
      />
      <Text
        size="sm"
        className={cn(
          'flex-1',
          notice.tone === 'ok' && 'text-emerald-900',
          notice.tone === 'warn' && 'text-amber-900',
          notice.tone === 'error' && 'text-red-900',
        )}
      >
        {notice.text}
      </Text>
      {notice.tone === 'error' && showRetry ? (
        <Button size="sm" variant="outline" label="Retry" onPress={onRetry} disabled={!canSave} />
      ) : null}
    </View>
  );
}
