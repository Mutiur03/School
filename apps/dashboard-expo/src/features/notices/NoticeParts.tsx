/**
 * Notices building blocks: chips, the date tile, a list row, the grouped list and the reading
 * view. Shared by the admin, teacher and student notices pages (NoticesScreen).
 */
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  FileText,
  MessageSquareText,
  Paperclip,
} from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import type { Notice } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  audienceLabel,
  dateTile,
  groupNotices,
  hasPdf,
  isScheduled,
  longDay,
  longWhen,
  smsLine,
} from './model';

export function ToggleChip({
  label,
  on,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on, disabled: !!disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'min-h-9 flex-row items-center justify-center rounded-full border px-3.5 active:opacity-70',
        on ? 'border-primary bg-primary' : 'border-border bg-background hover:bg-muted',
        disabled && 'opacity-50',
      )}
    >
      <Text size="sm" weight="medium" color={on ? 'primaryForeground' : 'foreground'}>
        {label}
      </Text>
    </Pressable>
  );
}

/** One-of choice tile ("Everyone" / "Only in the app", "Now" / "Pick a date"). */
export function ChoiceTile({
  title,
  hint,
  on,
  onPress,
  testID,
}: {
  title: string;
  hint?: string;
  on: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={title}
      onPress={onPress}
      className={cn(
        'min-h-12 grow basis-[45%] justify-center rounded-lg px-3 py-2 active:opacity-70',
        on ? 'border-primary bg-primary/5 border-2' : 'border-border border',
      )}
    >
      <Text size="sm" weight="semibold">
        {title}
      </Text>
      {hint ? (
        <Text size="xs" color="mutedForeground">
          {hint}
        </Text>
      ) : null}
    </Pressable>
  );
}

function DateTile({ notice }: { notice: Notice }) {
  const t = dateTile(notice);
  const later = isScheduled(notice);
  return (
    <View
      className={cn(
        'h-12 w-12 items-center justify-center rounded-lg',
        later ? 'bg-amber-100' : 'bg-primary/10',
      )}
    >
      <Text size="base" weight="bold" tabular className={later ? 'text-amber-900' : undefined}>
        {t.day}
      </Text>
      <Text size="xs" color="mutedForeground" className="-mt-0.5 text-[10px] uppercase">
        {t.month}
      </Text>
    </View>
  );
}

function metaLine(n: Notice, admin: boolean, all: readonly number[]): string {
  const parts: string[] = [];
  if (isScheduled(n)) parts.push(`Goes out ${longWhen(n)}`);
  if (admin || !n.is_public) parts.push(audienceLabel(n, all));
  if (admin && n.sms) parts.push(`Texted ${n.sms.sent}`);
  return parts.join(' · ');
}

export function NoticeRowItem({
  notice,
  admin,
  unread,
  selected,
  onPress,
}: {
  notice: Notice;
  admin: boolean;
  unread: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const { classes } = useSchoolClasses();
  const meta = metaLine(notice, admin, classes);
  return (
    <Pressable
      testID={`notice-${notice.id}`}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${unread ? 'New. ' : ''}${notice.title}`}
      onPress={onPress}
      className={cn(
        'min-h-[64px] flex-row items-start gap-3 rounded-lg px-3 py-3 active:opacity-70',
        selected ? 'bg-primary/10' : 'hover:bg-muted/60',
      )}
    >
      <DateTile notice={notice} />
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-center gap-2">
          {unread ? (
            <View
              testID={`notice-${notice.id}-unread`}
              className="bg-primary h-2 w-2 rounded-full"
            />
          ) : null}
          <Text
            size="sm"
            weight={unread ? 'bold' : 'semibold'}
            numberOfLines={2}
            className="min-w-0 flex-1"
          >
            {notice.title}
          </Text>
          {hasPdf(notice) ? <Icon icon={Paperclip} size={14} color="mutedForeground" /> : null}
        </View>
        {notice.body ? (
          <Text size="xs" color="mutedForeground" numberOfLines={2}>
            {notice.body}
          </Text>
        ) : null}
        {meta ? (
          <Text
            size="xs"
            color="mutedForeground"
            weight="medium"
            numberOfLines={1}
            className={isScheduled(notice) ? 'text-amber-700' : undefined}
          >
            {meta}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function NoticeGroups({
  list,
  admin,
  unread,
  selectedId,
  onOpen,
}: {
  list: readonly Notice[];
  admin: boolean;
  unread: ReadonlySet<number>;
  selectedId: number | null;
  onOpen: (n: Notice) => void;
}) {
  return (
    <View className="gap-4" testID="notice-list">
      {groupNotices(list).map((g) => (
        <View key={g.key} className="gap-1">
          <Text size="xs" weight="semibold" color="mutedForeground" caps className="px-3">
            {g.label}
          </Text>
          {g.items.map((n) => (
            <NoticeRowItem
              key={n.id}
              notice={n}
              admin={admin}
              unread={unread.has(n.id)}
              selected={n.id === selectedId}
              onPress={() => onOpen(n)}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

export function NoticeReader({
  notice,
  admin,
  onBack,
  onOpenPdf,
  actions,
  textsFailed,
  onRetryTexts,
  onViewTexted,
}: {
  notice: Notice;
  admin: boolean;
  /** Phone and tablet portrait: back to the list. */
  onBack?: () => void;
  onOpenPdf: () => void;
  /** Admin actions on wide screens (phones get the bottom bar). */
  actions?: ReactNode;
  textsFailed?: boolean;
  onRetryTexts?: () => void;
  /** Opens the list of guardians texted about this notice. */
  onViewTexted?: () => void;
}) {
  const later = isScheduled(notice);
  const { classes } = useSchoolClasses();
  return (
    <View className="gap-5" testID="notice-reader">
      {onBack ? (
        <Button
          variant="ghost"
          size="sm"
          icon={ArrowLeft}
          label="Notices"
          onPress={onBack}
          className="-ml-2 self-start"
          testID="notice-back"
        />
      ) : null}
      <View className="gap-2">
        <Text size="xs" color="mutedForeground" tabular>
          {longDay(notice)}
        </Text>
        <Text size="xl" weight="bold" color="heading" accessibilityRole="header" selectable>
          {notice.title}
        </Text>
        {actions ? <View className="mt-1 flex-row flex-wrap gap-2">{actions}</View> : null}
      </View>

      {later ? (
        <View className="flex-row items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5">
          <Icon icon={CalendarClock} size={16} color="mutedForeground" />
          <Text size="sm" className="flex-1 text-amber-900">
            {`Scheduled. It shows up for readers on ${longWhen(notice)}. Texts can go out once it is published.`}
          </Text>
        </View>
      ) : null}

      {textsFailed ? (
        <View
          testID="notice-texts-failed"
          className="border-destructive/40 bg-destructive/10 gap-2 rounded-lg border px-3 py-2.5"
        >
          <View className="flex-row items-start gap-2">
            <Icon icon={AlertTriangle} size={16} color="destructive" />
            <Text size="sm" color="destructive" className="flex-1">
              The notice is published, but the texts to guardians did not go out.
            </Text>
          </View>
          {onRetryTexts ? (
            <Button
              size="sm"
              variant="outline"
              label="Try the texts again"
              onPress={onRetryTexts}
              className="self-start"
              testID="notice-retry-texts"
            />
          ) : null}
        </View>
      ) : null}

      {notice.body ? (
        <Text size="base" selectable className="leading-6">
          {notice.body}
        </Text>
      ) : null}

      {hasPdf(notice) ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open the PDF of ${notice.title}`}
          onPress={onOpenPdf}
          testID="notice-open-pdf"
          className="border-border hover:bg-muted/40 flex-row items-center gap-3 rounded-lg border p-3 active:opacity-70"
        >
          <View className="bg-primary/10 h-10 w-10 items-center justify-center rounded-md">
            <Icon icon={FileText} size={20} color="primary" />
          </View>
          <View className="min-w-0 flex-1">
            <Text size="sm" weight="medium">
              Open the PDF
            </Text>
            <Text size="xs" color="mutedForeground">
              {notice.body ? 'Attached to this notice' : 'The full notice'}
            </Text>
          </View>
        </Pressable>
      ) : null}

      {admin && notice.sms ? (
        <View className="flex-row flex-wrap items-center gap-x-1.5 gap-y-1">
          <Icon icon={MessageSquareText} size={14} color="mutedForeground" />
          <Text size="xs" color="mutedForeground">
            {smsLine(notice.sms, classes)}
          </Text>
          {onViewTexted ? (
            <Button
              size="sm"
              variant="ghost"
              label="See who"
              onPress={onViewTexted}
              testID="notice-see-texted"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
