/**
 * Notices building blocks, drawn to the "School app notices" mockup: filter chips with a count,
 * the white date tile, list rows (inside a rounded card on phones, plain rows in the laptop list
 * pane), the reading view (date, title, who-sees-it pill, message, PDF card, texts card, the red
 * "texts didn't go out" box) and the admin actions under it. Shared by the admin, teacher and
 * student notices pages (NoticesScreen).
 */
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  ExternalLink,
  FileText,
  Globe,
  GraduationCap,
  MessageSquare,
  Pencil,
  TriangleAlert,
  Trash2,
  Users,
  type LucideIcon,
} from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { plural } from '@/features/admin/errors';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import type { Notice } from '@/lib/api';
import { pdfNameFromUrl } from '@/lib/files/pdf-name';
import { cn } from '@/lib/utils';
import {
  audienceLabel,
  dateTile,
  groupNotices,
  hasPdf,
  isScheduled,
  longDay,
  longWhen,
  MONTHS,
  smsLine,
} from './model';

/** One-of filter chip above the list ("All", "Unread 2", "Scheduled 1"). */
export function FilterChip({
  label,
  on,
  count,
  onPress,
  compact,
  testID,
}: {
  label: string;
  on: boolean;
  count?: number;
  onPress: () => void;
  /** Laptop list pane: 34px instead of 36px. */
  compact?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={count ? `${label}, ${count}` : label}
      onPress={onPress}
      className={cn(
        'shrink-0 flex-row items-center gap-1.5 rounded-full border active:opacity-80',
        compact ? 'min-h-[34px] px-3' : 'min-h-9 px-3.5',
        on ? 'border-primary bg-primary' : 'border-border bg-card hover:bg-muted',
      )}
    >
      <Text size="sm" weight="medium" color={on ? 'primaryForeground' : 'foreground'}>
        {label}
      </Text>
      {count ? (
        <View
          className={cn(
            'h-5 min-w-5 items-center justify-center rounded-full px-1.5',
            on ? 'bg-card' : 'bg-blue-600',
          )}
        >
          <Text
            size="xs"
            weight="semibold"
            tabular
            color={on ? 'foreground' : 'primaryForeground'}
            className={on ? undefined : 'text-white'}
          >
            {String(count)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Pick-many chip (audience in the writer, sections of a class). */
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
        'min-h-9 flex-row items-center justify-center rounded-full border px-3 active:opacity-80',
        on ? 'border-primary bg-primary' : 'border-control bg-card hover:bg-muted',
        disabled && 'opacity-50',
      )}
    >
      <Text size="sm" weight="medium" color={on ? 'primaryForeground' : 'foreground'}>
        {label}
      </Text>
    </Pressable>
  );
}

export function DateTile({ notice }: { notice: Notice }) {
  const t = dateTile(notice);
  return (
    <View className="border-border bg-card w-11 shrink-0 items-center rounded-[8px] border py-1">
      <Text weight="semibold" color="mutedForeground" className="text-[10px] uppercase leading-3">
        {t.month}
      </Text>
      <Text weight="bold" tabular className="text-[17px] leading-5">
        {t.day}
      </Text>
    </View>
  );
}

export const audienceIcon = (n: Pick<Notice, 'is_public' | 'for_teachers' | 'for_classes'>) =>
  n.is_public ? Globe : n.for_teachers && !n.for_classes.length ? Users : GraduationCap;

/** "Everyone: website and app", "Only in the app: Class 9, 10". */
export function audienceLong(
  n: Pick<Notice, 'is_public' | 'for_teachers' | 'for_classes'>,
  all?: readonly number[],
) {
  return n.is_public ? 'Everyone: website and app' : `Only in the app: ${audienceLabel(n, all)}`;
}

/** "Goes up 28 Dec". */
export const goesUp = (n: Notice) => {
  const t = dateTile(n);
  return `Goes up ${t.day} ${t.month}`;
};

/** "10 December 2026"; scheduled: "Scheduled for Monday, 28 December". */
export function dateLine(n: Notice) {
  if (isScheduled(n)) return `Scheduled for ${longDay(n)}`;
  const t = dateTile(n);
  const m = MONTHS.find((x) => x.startsWith(t.month)) ?? t.month;
  return `${t.day} ${m} ${t.y}`;
}

function Meta({ icon, label }: { icon?: LucideIcon; label: string }) {
  return (
    <View className="flex-row items-center gap-1">
      {icon ? <Icon icon={icon} size={13} color="mutedForeground" /> : null}
      <Text color="mutedForeground" className="text-[13px] leading-[17px]">
        {label}
      </Text>
    </View>
  );
}

export function NoticeRow({
  notice,
  admin,
  unread,
  selected,
  textsFailed,
  pane,
  divider,
  onPress,
}: {
  notice: Notice;
  admin: boolean;
  unread: boolean;
  selected: boolean;
  textsFailed?: boolean;
  /** Laptop and tablet list pane: rounded rows, the open one highlighted. */
  pane?: boolean;
  /** Phone card: a line above every row but the first. */
  divider?: boolean;
  onPress: () => void;
}) {
  const { classes } = useSchoolClasses();
  return (
    <Pressable
      testID={`notice-${notice.id}`}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${notice.title}${unread ? ', unread' : ''}`}
      onPress={onPress}
      className={cn(
        'flex-row items-start gap-3',
        pane
          ? cn('rounded-[10px] px-2 py-2.5', selected ? 'bg-muted' : 'hover:bg-muted/50')
          : cn('bg-card active:bg-muted/50 py-3 pl-3.5 pr-3', divider && 'border-border border-t'),
      )}
    >
      <DateTile notice={notice} />
      <View className="min-w-0 flex-1 gap-1">
        <Text weight={unread ? 'bold' : 'medium'} className="text-[15px] leading-5">
          {notice.title}
        </Text>
        <View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-1.5">
          {isScheduled(notice) ? (
            <View className="rounded-full bg-amber-100 px-2 py-px">
              <Text weight="semibold" className="text-[13px] leading-[17px] text-amber-800">
                {goesUp(notice)}
              </Text>
            </View>
          ) : null}
          <Meta icon={audienceIcon(notice)} label={audienceLabel(notice, classes)} />
          {hasPdf(notice) ? <Meta icon={pane ? undefined : FileText} label="PDF" /> : null}
          {admin && notice.sms ? (
            <Meta
              icon={pane ? undefined : MessageSquare}
              label={`Texted ${notice.sms.sent.toLocaleString()}`}
            />
          ) : null}
          {admin && textsFailed ? (
            <Text weight="semibold" color="destructive" className="text-[13px] leading-[17px]">
              Texts not sent
            </Text>
          ) : null}
        </View>
      </View>
      {unread ? (
        <View
          testID={`notice-${notice.id}-unread`}
          className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-blue-600"
        />
      ) : null}
    </Pressable>
  );
}

export function NoticeGroups({
  list,
  admin,
  unread,
  selectedId,
  failedTexts,
  pane,
  onOpen,
}: {
  list: readonly Notice[];
  admin: boolean;
  unread: ReadonlySet<number>;
  selectedId: number | null;
  failedTexts?: ReadonlySet<number>;
  pane?: boolean;
  onOpen: (n: Notice) => void;
}) {
  return (
    <View className={pane ? undefined : 'gap-3'} testID="notice-list">
      {groupNotices(list).map((g) => (
        <View key={g.key} className={pane ? 'gap-0.5' : 'mt-1 gap-2'}>
          <Text
            weight="semibold"
            color="mutedForeground"
            accessibilityRole="header"
            className={cn('text-[13px] leading-[18px]', pane ? 'px-2 pb-1.5 pt-3.5' : 'px-0.5')}
          >
            {g.label}
          </Text>
          {pane ? (
            g.items.map((n) => (
              <NoticeRow
                key={n.id}
                pane
                notice={n}
                admin={admin}
                unread={unread.has(n.id)}
                selected={n.id === selectedId}
                textsFailed={failedTexts?.has(n.id)}
                onPress={() => onOpen(n)}
              />
            ))
          ) : (
            <View
              className="border-border overflow-hidden rounded-[14px] border"
              style={{ boxShadow: '0 1px 2px 0 rgba(15, 23, 42, 0.05)' }}
            >
              {g.items.map((n, i) => (
                <NoticeRow
                  key={n.id}
                  notice={n}
                  admin={admin}
                  divider={i > 0}
                  unread={unread.has(n.id)}
                  selected={n.id === selectedId}
                  textsFailed={failedTexts?.has(n.id)}
                  onPress={() => onOpen(n)}
                />
              ))}
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

/** The PDF's own name from its key or URL ("winter-vacation-2026.pdf"). */
export const pdfName = (n: Pick<Notice, 'file' | 'download_url'>) =>
  pdfNameFromUrl(n.file ?? n.download_url ?? '');

/** The reading view. `wide`: the laptop and tablet reading pane sizes. */
export function NoticeArticle({
  notice,
  admin,
  wide,
  textsFailed,
  onRetryTexts,
  onOpenLogs,
  onOpenPdf,
  onViewTexted,
}: {
  notice: Notice;
  admin: boolean;
  wide?: boolean;
  textsFailed?: boolean;
  onRetryTexts?: () => void;
  onOpenLogs?: () => void;
  onOpenPdf: () => void;
  onViewTexted?: () => void;
}) {
  const { classes } = useSchoolClasses();
  const sms = admin ? notice.sms : null;
  return (
    <View className={wide ? 'gap-5' : 'gap-4'} testID="notice-reader">
      {admin && textsFailed ? (
        <View
          testID="notice-texts-failed"
          accessibilityRole="alert"
          className={cn(
            'border-destructive/30 bg-destructive/5 border',
            wide
              ? 'flex-row items-start gap-3 rounded-[12px] px-4 py-3.5'
              : 'gap-2.5 rounded-[14px] p-3.5',
          )}
        >
          <View className="flex-1 flex-row gap-2.5">
            <Icon icon={TriangleAlert} size={20} color="destructive" />
            <View className="flex-1 gap-0.5">
              <Text weight="semibold" className="text-[15px] leading-5 text-red-800">
                The notice is up, but the texts didn't go out
              </Text>
              <Text size="sm" className="leading-[19px] text-red-900">
                No credits were used. You can send them again.
              </Text>
            </View>
          </View>
          <View className={cn('flex-row gap-2', !wide && 'pl-[30px]')}>
            {onRetryTexts ? (
              <Button
                size="sm"
                variant="destructive"
                label="Try the texts again"
                onPress={onRetryTexts}
                className="h-10"
                testID="notice-retry-texts"
              />
            ) : null}
            {onOpenLogs && !wide ? (
              <Button
                size="sm"
                variant="outline"
                label="SMS logs"
                href="/sms"
                onPress={onOpenLogs}
                className="border-destructive/30 h-10"
              />
            ) : null}
          </View>
        </View>
      ) : null}

      <View className={wide ? 'gap-2' : 'gap-1.5'}>
        <Text
          color="mutedForeground"
          tabular
          className={wide ? 'text-sm leading-[18px]' : 'text-[13px] leading-[18px]'}
        >
          {dateLine(notice)}
        </Text>
        <Text
          weight="semibold"
          accessibilityRole="header"
          selectable
          className={wide ? 'text-[30px] leading-9' : 'text-2xl leading-[30px]'}
        >
          {notice.title}
        </Text>
        <View className="mt-1 flex-row flex-wrap gap-1.5">
          <View
            className={cn(
              'flex-row items-center gap-[5px] rounded-full px-2.5 py-[3px]',
              wide ? 'bg-border' : 'bg-muted',
            )}
          >
            <Icon icon={audienceIcon(notice)} size={14} color="foreground" />
            <Text weight="medium" className="text-[13px] leading-[18px] text-slate-700">
              {audienceLong(notice, classes)}
            </Text>
          </View>
          {isScheduled(notice) ? (
            <View className="rounded-full bg-amber-100 px-2.5 py-[3px]">
              <Text weight="semibold" className="text-[13px] leading-[18px] text-amber-800">
                {`Hidden until ${dateTile(notice).day} ${dateTile(notice).month}`}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {notice.body ? (
        <Text selectable className={wide ? 'text-[17px] leading-[27px]' : 'text-base leading-6'}>
          {notice.body}
        </Text>
      ) : null}

      {hasPdf(notice) ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open the PDF of ${notice.title}`}
          onPress={onOpenPdf}
          testID="notice-open-pdf"
          className={cn(
            'border-border bg-card hover:bg-muted/40 flex-row items-center border active:opacity-80',
            wide ? 'gap-3.5 rounded-[12px] px-4 py-3.5' : 'gap-3 rounded-[14px] px-3.5 py-3',
          )}
          style={{ boxShadow: '0 1px 2px 0 rgba(15, 23, 42, 0.05)' }}
        >
          <View
            className={cn(
              'items-center justify-center rounded-[8px] bg-red-100',
              wide ? 'h-[52px] w-11' : 'h-[46px] w-10',
            )}
          >
            <Text weight="bold" className={cn('text-red-700', wide ? 'text-xs' : 'text-[11px]')}>
              PDF
            </Text>
          </View>
          <View className="min-w-0 flex-1">
            <Text weight="medium" numberOfLines={1} className="text-[15px] leading-5">
              {pdfName(notice)}
            </Text>
            <Text color="mutedForeground" className="text-[13px] leading-[17px]">
              {wide ? 'Opens in a new tab' : 'Tap to open'}
            </Text>
          </View>
          {wide ? (
            <View className="bg-muted h-9 justify-center rounded-[8px] px-3">
              <Text size="sm" weight="semibold">
                Open
              </Text>
            </View>
          ) : (
            <Icon icon={ExternalLink} size={18} color="mutedForeground" />
          )}
        </Pressable>
      ) : null}

      {sms && !textsFailed ? (
        <View
          testID="notice-texts-card"
          className={cn(
            'border-border flex-row items-center gap-3 border',
            wide ? 'bg-card rounded-[12px] px-4 py-3.5' : 'bg-muted/50 rounded-[14px] px-3.5 py-3',
          )}
        >
          <View className="h-9 w-9 items-center justify-center rounded-[10px] bg-blue-100">
            <Icon icon={MessageSquare} size={18} rawColor="#1447e6" />
          </View>
          <View className="min-w-0 flex-1">
            <Text
              weight="semibold"
              className={wide ? 'text-[15px] leading-5' : 'text-sm leading-[19px]'}
            >
              {`Texted ${plural(sms.sent, 'guardian')}`}
            </Text>
            <Text color="mutedForeground" className="text-[13px] leading-[17px]">
              {smsLine(sms, classes).split(' · ').slice(1).join(' · ') ||
                'Guardians of the picked classes'}
            </Text>
          </View>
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

/** Phone: Edit, Text guardians and a delete square, pinned under the reading view. */
export function NoticeActionBar({
  canText,
  onEdit,
  onText,
  onDelete,
}: {
  canText: boolean;
  onEdit: () => void;
  onText: () => void;
  onDelete: () => void;
}) {
  return (
    <View
      className="border-border bg-card flex-row gap-2 border-t px-3 pb-3.5 pt-2.5"
      testID="notice-action-bar"
    >
      <BarButton icon={Pencil} label="Edit" onPress={onEdit} testID="notice-edit" />
      {canText ? (
        <BarButton
          icon={MessageSquare}
          label="Text guardians"
          onPress={onText}
          wide
          testID="notice-text"
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Delete notice"
        testID="notice-delete"
        onPress={onDelete}
        className="border-destructive/30 bg-card h-12 w-12 items-center justify-center rounded-[12px] border active:opacity-70"
      >
        <Icon icon={Trash2} size={18} color="destructive" />
      </Pressable>
    </View>
  );
}

function BarButton({
  icon,
  label,
  onPress,
  wide,
  testID,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  wide?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      onPress={onPress}
      className={cn(
        'border-border bg-card min-h-12 flex-row items-center justify-center gap-2 rounded-[12px] border active:opacity-70',
        wide ? 'flex-[1.4]' : 'flex-1',
      )}
    >
      <Icon icon={icon} size={17} color="foreground" />
      <Text weight="semibold" className="text-[15px] leading-5">
        {label}
      </Text>
    </Pressable>
  );
}

/** Laptop and tablet: the white bar over the reading pane with the admin actions. */
export function NoticeToolbar({
  notice,
  canText,
  onEdit,
  onText,
  onDelete,
}: {
  notice: Notice;
  canText: boolean;
  onEdit: () => void;
  onText: () => void;
  onDelete: () => void;
}) {
  return (
    <View
      className="border-border bg-card flex-row items-center justify-end gap-2 border-b px-6 py-3"
      testID="notice-toolbar"
    >
      <Text color="mutedForeground" className="flex-1 text-[13px]" numberOfLines={1}>
        {`${isScheduled(notice) ? 'Scheduled for' : 'Published'} ${longWhen(notice)}`}
      </Text>
      <Button variant="outline" icon={Pencil} label="Edit" onPress={onEdit} testID="notice-edit" />
      {canText ? (
        <Button
          variant="outline"
          icon={MessageSquare}
          label="Text guardians"
          onPress={onText}
          testID="notice-text"
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Delete notice"
        testID="notice-delete"
        onPress={onDelete}
        className="border-destructive/30 bg-card hover:bg-destructive/5 h-10 w-10 items-center justify-center rounded-[10px] border"
      >
        <Icon icon={Trash2} size={18} color="destructive" />
      </Pressable>
    </View>
  );
}
