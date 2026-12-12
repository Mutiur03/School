/**
 * "Review before saving": counts, the students it lists, SMS cost, then Save & send SMS.
 * A bottom sheet on phones; `asDialog` shows the same content as a centred dialog on tablets
 * and laptops.
 */
import { ScrollView, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Loader2, MessageSquare, Send } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import { Sheet } from './Sheet';

export interface ReviewTile {
  label: string;
  value: number;
  tone: 'present' | 'absent' | 'ran' | 'neutral';
}

const TILE: Record<ReviewTile['tone'], { box: string; text: string }> = {
  present: { box: 'bg-emerald-100', text: 'text-emerald-800' },
  absent: { box: 'bg-red-100', text: 'text-red-700' },
  ran: { box: 'bg-amber-100', text: 'text-amber-800' },
  neutral: { box: 'bg-muted', text: 'text-foreground' },
};

export function ReviewSheet({
  open,
  onClose,
  title,
  subtitle,
  tiles,
  namesLabel,
  names,
  warning,
  smsLine,
  smsWarn,
  saving,
  canSave,
  onConfirm,
  asDialog = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  tiles: ReviewTile[];
  namesLabel: string;
  names: string[];
  warning?: string | null;
  smsLine?: string | null;
  smsWarn?: boolean;
  saving: boolean;
  canSave: boolean;
  onConfirm: () => void;
  asDialog?: boolean;
}) {
  const content = (
    <>
      <View className="flex-row gap-2">
        {tiles.map((t) => (
          <View key={t.label} className={cn('flex-1 rounded-xl px-3 py-2', TILE[t.tone].box)}>
            <Text size="xs" className={TILE[t.tone].text}>
              {t.label}
            </Text>
            <Text size="2xl" weight="semibold" tabular className={TILE[t.tone].text}>
              {t.value.toLocaleString()}
            </Text>
          </View>
        ))}
      </View>
      {names.length ? (
        <View className="gap-1.5">
          <Text size="sm" weight="semibold">
            {namesLabel}
          </Text>
          <ScrollView style={{ maxHeight: 132 }} nestedScrollEnabled>
            <View className="flex-row flex-wrap gap-1.5">
              {names.map((n) => (
                <View key={n} className="bg-muted rounded-full px-2.5 py-1">
                  <Text size="sm">{n}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      ) : null}
      {warning ? (
        <View className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
          <Text size="sm" className="text-amber-900">
            {warning}
          </Text>
        </View>
      ) : null}
      {smsLine ? (
        <View className="flex-row items-center gap-2.5">
          <Icon
            icon={MessageSquare}
            size={18}
            color={smsWarn ? 'destructive' : 'mutedForeground'}
          />
          <Text size="sm" className="flex-1" color={smsWarn ? 'destructive' : 'foreground'}>
            {smsLine}
          </Text>
        </View>
      ) : null}
    </>
  );
  const back = (
    <Button
      variant="outline"
      size="lg"
      label="Back"
      onPress={onClose}
      className={asDialog ? undefined : 'h-12'}
    />
  );
  const confirm = (
    <Button
      testID="att-review-save"
      size="lg"
      className={asDialog ? undefined : 'h-12 flex-1'}
      icon={saving ? Loader2 : Send}
      label={saving ? 'Saving…' : 'Save & send SMS'}
      disabled={saving || !canSave}
      onPress={onConfirm}
    />
  );
  if (asDialog)
    return (
      <Dialog
        open={open}
        onClose={onClose}
        title={title}
        description={subtitle}
        size="md"
        testID="att-review"
        footer={
          <>
            {back}
            {confirm}
          </>
        }
      >
        {content}
      </Dialog>
    );
  return (
    <Sheet open={open} onClose={onClose} title={title} subtitle={subtitle} testID="att-review">
      {content}
      <View className="flex-row gap-2.5 pt-1">
        {back}
        {confirm}
      </View>
    </Sheet>
  );
}
