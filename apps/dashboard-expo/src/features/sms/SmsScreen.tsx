/**
 * SMS management, built to the "School app SMS management" mockup. Three sections:
 * - Overview: the balance card (red when low), failed texts today, credits used (7 / 30 / 90
 *   days, stacked by kind), four counts and requests for more texts.
 * - Sent: every send (an attendance run for a class, a message to classes, a test) under day
 *   headings, with its result. Phones open a send full screen with a back arrow; laptops show it
 *   beside the list. Failed texts of a send can be sent again after a confirmation.
 * - Automatic texts: the master switch, English or Bangla, the three attendance texts with an
 *   on/off switch, a preview and an Edit text sheet, and a test text.
 * Layouts follow the content width beside the navigation, as in the mockup: two columns from
 * 900px, the Sent list with its detail beside it from 980px.
 * Retry, "Send a text" and the test text send real messages (credits); each needs a press and,
 * for a send to classes or a retry, a confirmation. Every endpoint is admin only and tenant
 * scoped on the server.
 */
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { calculateSMSCount, PHONE_NUMBER } from '@school/shared-schemas';
import { router, useLocalSearchParams } from 'expo-router';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { ActionBar } from '@/components/ui/ActionBar';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DateInput } from '@/components/ui/DateInput';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import {
  ArrowLeft,
  ClipboardList,
  Inbox,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  Send,
  Smartphone,
  type LucideIcon,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Pagination } from '@/components/ui/Pagination';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { todayYmd } from '@/features/holidays/model';
import {
  Card,
  Pill,
  PickChip,
  RowButton,
  SectionTabs,
  SegPick,
  StatsRow,
  Switch,
  Tile,
  useContentWidth,
  type PillTone,
} from '@/features/sms/look';
import {
  CORE_TOKENS,
  ELECTIVE_TOKENS,
  LANGUAGE_LABELS,
  SAMPLE_SMS_VALUES,
  TEMPLATES,
  bulkCost,
  displayDate,
  fillSmsTemplate,
  initialRequired,
  langField,
  otherLanguageNote,
  settingsErrors,
  templateError,
  testSmsErrors,
  type AnyTemplateField,
  type SmsCounter,
  type SmsTemplateValues,
  type TemplateField,
} from '@/features/sms/model';
import {
  SEND_CATEGORY_LABELS,
  TOPUP_PRESETS,
  TOPUP_STATUS_LABELS,
  balanceCardModel,
  balanceState,
  creditsLine,
  dayBefore,
  groupByDay,
  priceLine,
  sendPill,
  sendSub,
  sendTone,
  sendsSummary,
  sentAtLabel,
  sentByLine,
  textLanguage,
  timeLabel,
  usageModel,
  type BalanceState,
  type SendTone,
} from '@/features/sms/overview-model';
import { UsageChart } from '@/features/sms/UsageChart';
import { useMinWidth } from '@/hooks/useBreakpoint';
import type {
  SmsLanguage,
  SmsSend,
  SmsSendCategory,
  SmsSettings,
  SmsTopupRequest,
  SmsTopupStatus,
} from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { usePullRefresh } from '@/hooks/usePullRefresh';

type Tab = 'overview' | 'sent' | 'automatic';
const TABS: readonly Tab[] = ['overview', 'sent', 'automatic'];
const asTab = (v: string | undefined): Tab => TABS.find((t) => t === v) ?? 'overview';
type CategoryFilter = SmsSendCategory | 'all';
const counter: SmsCounter = calculateSMSCount;
const SEND_LIMIT = 20;
const RED_TEXT = 'text-red-800 dark:text-red-300';
const TOPUP_TONE: Record<SmsTopupStatus, PillTone> = {
  pending: 'amber',
  approved: 'green',
  declined: 'red',
};
const SEND_PILL: Record<SendTone, PillTone> = { failed: 'red', pending: 'amber', sent: 'green' };
const ICON_BOX: Record<SendTone, string> = {
  failed: 'bg-red-100 dark:bg-red-950',
  pending: 'bg-amber-100 dark:bg-amber-950',
  sent: 'bg-emerald-100 dark:bg-emerald-950',
};
const CATEGORY_ICON: Record<SmsSendCategory, LucideIcon> = {
  attendance: ClipboardList,
  bulk: MessageSquare,
  test: Smartphone,
};
const failedTodayParams = (date: string) =>
  ({ category: 'all', status: 'failed', date, page: 1, limit: 100 }) as const;
const credits = (n: number) => `${n} credit${n === 1 ? '' : 's'}`;

function useInvalidate() {
  const queryClient = useQueryClient();
  const { resolution } = useTenant();
  return (...keys: string[]) => {
    for (const k of keys) {
      void queryClient.invalidateQueries({ queryKey: privateQueryKey(resolution.tenantKey, k) });
    }
  };
}

/** Small uppercase label above a group ("MESSAGE", "INSERT", "DAY"). */
function GroupLabel({ children }: { children: string }) {
  return (
    <Text size="xs" weight="bold" color="mutedForeground" className="tracking-wider">
      {children}
    </Text>
  );
}

function CardTitle({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <View className="flex-row items-start justify-between gap-3">
      <View className="min-w-0 flex-1">
        <Text size="base" weight="semibold">
          {title}
        </Text>
        {sub ? (
          <Text size="sm" color="mutedForeground">
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

function Note({ error, hint }: { error?: string; hint?: string }) {
  if (error) {
    return (
      <Text size="xs" color="destructive">
        {error}
      </Text>
    );
  }
  return hint ? (
    <Text size="xs" color="mutedForeground">
      {hint}
    </Text>
  ) : null;
}

/** The grey message bubble of the mockup (a sent text, a preview). */
function Bubble({ children, testID }: { children: string; testID?: string }) {
  return (
    <View
      className="max-w-full self-start rounded-[14px] rounded-bl-[4px] bg-slate-100 px-3.5 py-2.5 dark:bg-slate-800"
      testID={testID}
    >
      <Text size="sm">{children}</Text>
    </View>
  );
}

// ─── Overview ────────────────────────────────────────────────────────────────

function BalanceCard({
  wide,
  balance,
  loading,
  selfHosted,
  state,
  avg,
  topups,
  onRequest,
  onCompose,
}: {
  wide: boolean;
  balance: number | null;
  loading: boolean;
  selfHosted: boolean;
  state: BalanceState;
  avg: number;
  topups: readonly SmsTopupRequest[];
  onRequest: () => void;
  onCompose: () => void;
}) {
  const m = balanceCardModel(state, selfHosted);
  const red = m.alert;
  const waiting = topups.find((t) => t.status === 'pending');
  const lastAdded = topups.find((t) => t.status === 'approved');
  const rows: [string, string][] = [
    [
      'Last top-up',
      lastAdded
        ? `${lastAdded.amount.toLocaleString()} on ${displayDate(lastAdded.created_at)}`
        : 'None yet',
    ],
    ['Usual use', avg > 0 ? `${Math.round(avg).toLocaleString()} a school day` : 'None yet'],
    ['Account', selfHosted ? 'Own SMS account' : 'Shared with the platform'],
  ];
  return (
    <Card
      tone={red ? 'red' : 'plain'}
      className={cn('gap-3', wide ? 'p-5' : 'p-[18px]')}
      testID="sms-balance-card"
    >
      <View className="flex-row items-center justify-between gap-2">
        <Text
          size="sm"
          weight="semibold"
          color={red ? undefined : 'mutedForeground'}
          className={red ? RED_TEXT : undefined}
        >
          {m.title}
        </Text>
        <Pill label={m.pill} tone={red ? 'red' : selfHosted ? 'blue' : 'grey'} />
      </View>
      {loading ? (
        <Skeleton height={44} />
      ) : (
        <View className="flex-row flex-wrap items-baseline gap-x-2">
          <Text
            size="2xl"
            weight="bold"
            tabular
            className={cn(
              wide ? 'text-[44px] leading-[50px]' : 'text-[40px] leading-[46px]',
              red && RED_TEXT,
            )}
            testID="sms-balance"
          >
            {balance != null ? balance.toLocaleString() : '—'}
          </Text>
          <Text size="sm" color="mutedForeground">
            texts left
          </Text>
        </View>
      )}
      <Text size="sm" color="mutedForeground">
        {state.line}
      </Text>
      {m.warn ? (
        <Text size="sm" weight="medium" className={RED_TEXT} testID="sms-balance-warn">
          Absent alerts stop when the balance reaches 0. Teachers see this warning when they take
          attendance.
        </Text>
      ) : null}
      {wide ? (
        <View className="border-border gap-2 border-t pt-3">
          {rows.map(([k, v]) => (
            <View key={k} className="flex-row justify-between gap-3">
              <Text size="sm" color="mutedForeground">
                {k}
              </Text>
              <Text size="sm" weight="medium" tabular className="shrink text-right">
                {v}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <View className="flex-row gap-2.5">
          {selfHosted ? null : (
            <Button
              icon={Plus}
              label="Request more"
              variant={red ? 'default' : 'outline'}
              disabled={!!waiting}
              onPress={onRequest}
              className="h-11 flex-1 rounded-xl"
              testID="sms-request-more"
            />
          )}
          <Button
            icon={Send}
            label="Send a text"
            variant={red && !selfHosted ? 'outline' : 'default'}
            onPress={onCompose}
            className="h-11 flex-1 rounded-xl"
            testID="sms-compose"
          />
        </View>
      )}
      {!selfHosted && waiting ? (
        <View
          className="rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40"
          testID="sms-topup-waiting"
        >
          <Text size="sm" className="text-amber-900 dark:text-amber-200">
            {`You asked for ${waiting.amount.toLocaleString()} more texts on ${displayDate(
              waiting.created_at,
            )}. They are added once the platform approves.`}
          </Text>
        </View>
      ) : null}
      {selfHosted ? (
        <Text size="xs" color="mutedForeground" testID="sms-self-hosted">
          You use your own SMS gateway. Top up with your provider.
        </Text>
      ) : null}
    </Card>
  );
}

function TopupsCard({
  wide,
  topups,
  loading,
}: {
  wide: boolean;
  topups: readonly SmsTopupRequest[];
  loading: boolean;
}) {
  return (
    <Card className={cn('gap-1', wide ? 'p-5' : 'p-4')} testID="sms-topups">
      <CardTitle title="Top-ups" />
      {loading ? (
        <Skeleton height={60} />
      ) : topups.length === 0 ? (
        <Text size="sm" color="mutedForeground">
          No requests yet. Use Request more when the balance runs low.
        </Text>
      ) : (
        topups.slice(0, 5).map((t, i) => (
          <View
            key={t.id}
            className={cn(
              'flex-row items-center justify-between gap-3 py-2.5',
              i > 0 && 'border-border border-t',
            )}
          >
            <View className="min-w-0 flex-1">
              <Text size="sm" weight="semibold" tabular>
                {t.amount.toLocaleString()} texts
              </Text>
              <Text size="xs" color="mutedForeground" numberOfLines={1}>
                {[displayDate(t.created_at), t.requested_by_name, t.decision_note]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <Pill label={TOPUP_STATUS_LABELS[t.status]} tone={TOPUP_TONE[t.status]} />
          </View>
        ))
      )}
    </Card>
  );
}

function OverviewTab({
  wide,
  cw,
  balance,
  balanceLoading,
  selfHosted,
  settings,
  topups,
  topupsLoading,
  failedSends,
  onTurnOn,
  onRequest,
  onCompose,
  onFailed,
  onOpenSend,
}: {
  wide: boolean;
  /** Content width beside the navigation. */
  cw: number;
  balance: number | null;
  balanceLoading: boolean;
  /** Own gateway: the school pays its provider, so there is nothing to request from the platform. */
  selfHosted: boolean;
  settings: SmsSettings | undefined;
  topups: readonly SmsTopupRequest[];
  topupsLoading: boolean;
  failedSends: readonly SmsSend[];
  onTurnOn: () => void;
  onRequest: () => void;
  onCompose: () => void;
  onFailed: () => void;
  onOpenSend: (id: number) => void;
}) {
  const { sms } = useApi();
  const { resolution } = useTenant();
  const today = todayYmd();

  const usageQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-usage', 90),
    queryFn: ({ signal }) => sms.usage(90, signal),
    staleTime: 60_000,
  });

  const month = useMemo(() => usageModel(usageQ.data ?? [], 30, today), [usageQ.data, today]);
  const todayUsed = usageQ.data?.find((d) => d.date.slice(0, 10) === today)?.count ?? 0;
  const failedToday = failedSends.reduce((s, x) => s + x.counts.failed, 0);
  const state = balanceState(balance, month.avg);
  const nothingYet =
    usageQ.isSuccess && usageQ.data.every((d) => d.count === 0) && failedSends.length === 0;
  const pad = wide ? 'p-5' : 'p-4';

  const balanceCard = (
    <BalanceCard
      wide={wide}
      balance={balance}
      loading={balanceLoading}
      selfHosted={selfHosted}
      state={state}
      avg={month.avg}
      topups={topups}
      onRequest={onRequest}
      onCompose={onCompose}
    />
  );

  const offCard =
    settings && !settings.is_active && !nothingYet ? (
      <Card tone="amber" className={cn('gap-2', pad)} testID="sms-off-banner">
        <CardTitle
          title="Automatic attendance texts are off"
          sub="Guardians get no absent alerts."
          right={<Button size="sm" label="Turn on" onPress={onTurnOn} />}
        />
      </Card>
    ) : null;

  const failedRow =
    failedToday > 0 ? (
      <RowButton
        icon={RotateCw}
        tone="red"
        title={`${plural(failedToday, 'text')} failed today`}
        sub={`From ${plural(failedSends.length, 'send')}. Tap to see who and retry.`}
        onPress={onFailed}
        testID="sms-failed-banner"
      />
    ) : null;

  const emptySteps = (
    <Card className={cn('gap-3', pad)} testID="sms-empty">
      <CardTitle
        title="No texts sent yet"
        sub="Two steps get guardians their first absent alert."
      />
      <RowButton
        lead="1"
        title={settings?.is_active ? 'Automatic texts are on' : 'Turn on automatic texts'}
        sub="Pick the language and the texts guardians get."
        onPress={onTurnOn}
        testID="sms-step-turn-on"
      />
      <RowButton
        lead="2"
        title="Take attendance"
        sub="Absent alerts go out when a teacher submits it."
        href="/attendance"
        onPress={() => router.push('/attendance')}
        testID="sms-step-attendance"
      />
    </Card>
  );

  const tiles = [
    <Tile key="today" label="Used today" value={todayUsed.toLocaleString()} sub="credits" />,
    <Tile
      key="usual"
      label="Usual school day"
      value={Math.round(month.avg).toLocaleString()}
      sub="last 30 days"
    />,
    <Tile key="month" label="Last 30 days" value={month.total.toLocaleString()} sub="credits" />,
    <Tile
      key="failed"
      label="Failed today"
      value={failedToday.toLocaleString()}
      sub={failedToday ? 'open Sent to retry' : 'none'}
      red={failedToday > 0}
    />,
  ];
  const kpis = wide ? (
    <View className="flex-row gap-5" testID="sms-kpis">
      {tiles}
    </View>
  ) : (
    <View className="gap-3" testID="sms-kpis">
      <View className="flex-row gap-3">{tiles.slice(0, 2)}</View>
      <View className="flex-row gap-3">{tiles.slice(2)}</View>
    </View>
  );

  const topupCard = selfHosted ? null : (
    <TopupsCard wide={wide} topups={topups} loading={topupsLoading} />
  );
  const chart = (
    <UsageChart days={usageQ.data} today={today} loading={usageQ.isPending} tall={wide} />
  );

  if (!wide) {
    return (
      <View className="gap-3.5">
        {offCard}
        {balanceCard}
        {nothingYet ? emptySteps : null}
        {failedRow}
        {nothingYet ? null : chart}
        {nothingYet ? null : kpis}
        {topupCard}
      </View>
    );
  }

  const failedList = (
    <Card className="gap-1 p-5" testID="sms-failed-today">
      <CardTitle
        title="Failed today"
        right={failedToday ? <Pill label={plural(failedToday, 'text')} tone="red" /> : null}
      />
      {failedSends.length === 0 ? (
        <Text size="sm" color="mutedForeground">
          Nothing failed today.
        </Text>
      ) : (
        <>
          {failedSends.slice(0, 5).map((s) => {
            const pill = sendPill(s.counts);
            return (
              <Pressable
                key={s.id}
                onPress={() => onOpenSend(s.id)}
                accessibilityRole="button"
                className="border-border flex-row items-center gap-3 border-t py-2.5"
              >
                <View className="min-w-0 flex-1">
                  <Text size="sm" weight="semibold" numberOfLines={1}>
                    {s.title}
                  </Text>
                  <Text size="xs" color="mutedForeground">
                    {timeLabel(s.created_at)}
                  </Text>
                </View>
                <Pill label={pill.label} tone={SEND_PILL[pill.tone]} />
              </Pressable>
            );
          })}
          <Button
            variant="outline"
            icon={RotateCw}
            label="See who and retry"
            onPress={onFailed}
            className="mt-2 self-start"
            testID="sms-failed-banner"
          />
        </>
      )}
    </Card>
  );
  const twoCols = cw >= 900;
  const pairCols = cw >= 760;

  return (
    <View className="gap-5">
      {offCard}
      {twoCols ? (
        <View className="flex-row items-start gap-5">
          <View className="min-w-0 flex-1">{balanceCard}</View>
          <View className="min-w-0 flex-[2]">{nothingYet ? emptySteps : chart}</View>
        </View>
      ) : (
        <>
          {balanceCard}
          {nothingYet ? emptySteps : chart}
        </>
      )}
      {nothingYet ? null : kpis}
      {pairCols ? (
        <View className="flex-row items-start gap-5">
          <View className="min-w-0 flex-1">{failedList}</View>
          {topupCard ? <View className="min-w-0 flex-1">{topupCard}</View> : null}
        </View>
      ) : (
        <>
          {failedList}
          {topupCard}
        </>
      )}
    </View>
  );
}

// ─── Sent ────────────────────────────────────────────────────────────────────

function SendIcon({ s, small }: { s: SmsSend; small?: boolean }) {
  const tone = sendTone(s.counts);
  return (
    <View
      className={cn(
        'items-center justify-center',
        small ? 'h-8 w-8 rounded-lg' : 'h-9 w-9 rounded-[10px]',
        ICON_BOX[tone],
      )}
    >
      <Icon
        icon={CATEGORY_ICON[s.category]}
        size={small ? 16 : 18}
        color={tone === 'failed' ? 'destructive' : 'foreground'}
      />
    </View>
  );
}

/** Phone row: icon square, title and time, where it came from, result and credits. */
function SendRow({ s, onPress }: { s: SmsSend; onPress: () => void }) {
  const pill = sendPill(s.counts);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="border-border bg-card flex-row items-start gap-3 rounded-[14px] border p-3"
      testID={`sms-send-${s.id}`}
    >
      <SendIcon s={s} />
      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row items-center justify-between gap-2">
          <Text size="sm" weight="semibold" numberOfLines={1} className="flex-1">
            {s.title}
          </Text>
          <Text size="xs" color="mutedForeground" tabular>
            {timeLabel(s.created_at)}
          </Text>
        </View>
        <Text size="xs" color="mutedForeground" numberOfLines={1}>
          {sendSub(s)}
        </Text>
        <View className="flex-row flex-wrap gap-1.5">
          <Pill label={pill.label} tone={SEND_PILL[pill.tone]} />
          <Pill label={creditsLine(s.counts.texts)} tone="grey" />
        </View>
      </View>
    </Pressable>
  );
}

/** Laptop and tablet table: What, Time, Result, Credits, under day headings. */
function SendTable({
  items,
  current,
  onOpen,
}: {
  items: readonly SmsSend[];
  current: number | null;
  onOpen: (id: number) => void;
}) {
  const head = (label: string, className: string) => (
    <Text
      size="xs"
      weight="bold"
      color="mutedForeground"
      className={cn('tracking-wider', className)}
    >
      {label}
    </Text>
  );
  return (
    <Card className="overflow-hidden" testID="sms-sends">
      <View className="border-border bg-muted/40 flex-row gap-3 border-b px-4 py-2.5">
        {head('WHAT', 'min-w-0 flex-1')}
        {head('TIME', 'w-20')}
        {head('RESULT', 'w-[150px]')}
        {head('CREDITS', 'w-[60px] text-right')}
      </View>
      {groupByDay(items).map(({ day, item: s }) => {
        const pill = sendPill(s.counts);
        const on = current === s.id;
        return (
          <Fragment key={s.id}>
            {day ? (
              <View className="border-border border-b px-4 pb-1.5 pt-3">
                <GroupLabel>{day}</GroupLabel>
              </View>
            ) : null}
            <Pressable
              onPress={() => onOpen(s.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              className={cn(
                'border-border flex-row items-center gap-3 border-b px-4 py-3',
                on ? 'bg-muted' : 'hover:bg-muted/50',
              )}
              testID={`sms-send-${s.id}`}
            >
              <View className="min-w-0 flex-1 flex-row items-center gap-3">
                <SendIcon s={s} small />
                <View className="min-w-0 flex-1">
                  <Text size="sm" weight="semibold" numberOfLines={1}>
                    {s.title}
                  </Text>
                  <Text size="xs" color="mutedForeground" numberOfLines={1}>
                    {sendSub(s)}
                  </Text>
                </View>
              </View>
              <Text size="sm" color="mutedForeground" tabular className="w-20">
                {timeLabel(s.created_at)}
              </Text>
              <View className="w-[150px]">
                <Pill label={pill.label} tone={SEND_PILL[pill.tone]} />
              </View>
              <Text size="sm" weight="semibold" tabular className="w-[60px] text-right">
                {s.counts.texts.toLocaleString()}
              </Text>
            </Pressable>
          </Fragment>
        );
      })}
    </Card>
  );
}

function SendDetail({ id }: { id: number }) {
  const { sms } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const invalidate = useInvalidate();
  const [confirm, setConfirm] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-send', id),
    queryFn: ({ signal }) => sms.send(id, signal),
  });
  const retry = useMutation({
    mutationFn: () => sms.retrySend(id),
    onSuccess: (r) => {
      setConfirm(false);
      toast.success(
        r.failed
          ? `Sent ${r.successful} again, ${r.failed} still failed`
          : `Sent ${plural(r.successful, 'text')} again`,
      );
      invalidate('sms-send', 'sms-sends', 'sms-balance', 'sms-usage');
    },
    onError: (e) => {
      setConfirm(false);
      toast.error(mutationErrorMessage(e, "Couldn't send the failed texts again"));
    },
  });

  if (q.isPending) {
    return (
      <View className="gap-3">
        <Skeleton height={40} />
        <Skeleton height={120} />
      </View>
    );
  }
  if (q.isError) {
    return (
      <ErrorState
        title="Couldn't load this send."
        message={q.error.message}
        onRetry={() => void q.refetch()}
      />
    );
  }
  const s = q.data;
  const failed = s.logs.filter((l) => l.status === 'failed');
  const rest = s.logs.filter((l) => l.status !== 'failed');
  const shown = showAll ? rest : rest.slice(0, 5);
  const c = s.message ? counter(s.message) : null;
  return (
    <View className="gap-4" testID="sms-send-detail">
      <View className="gap-0.5">
        <Text size="lg" weight="semibold">
          {s.title}
        </Text>
        <Text size="xs" color="mutedForeground">
          {`${sentAtLabel(s.created_at)} · ${sendSub(s)}`}
        </Text>
      </View>
      <StatsRow
        stats={[
          { label: 'Sent', value: s.counts.sent.toLocaleString(), tone: 'green' },
          {
            label: 'Failed',
            value: s.counts.failed.toLocaleString(),
            tone: s.counts.failed ? 'red' : undefined,
          },
          { label: 'Sending', value: s.counts.pending.toLocaleString() },
          { label: 'Credits', value: s.counts.texts.toLocaleString() },
        ]}
      />
      {s.message && c ? (
        <View className="gap-2">
          <GroupLabel>MESSAGE</GroupLabel>
          <Bubble>{s.message}</Bubble>
          <Text size="xs" color="mutedForeground">
            {[
              textLanguage(s.message),
              `about ${c.length} characters`,
              `${credits(c.count)} per guardian`,
              sentByLine(s.sent_by_name, s.sent_by_role).toLowerCase(),
            ].join(' · ')}
          </Text>
        </View>
      ) : null}
      {failed.length ? (
        <Card tone="red" className="gap-3 p-4" testID="sms-send-failed">
          <Text size="sm" weight="semibold" className={RED_TEXT}>
            {`Didn't go out · ${failed.length}`}
          </Text>
          {failed.map((l) => (
            <View key={l.id} className="flex-row items-start gap-2.5">
              <View className="mt-1.5 h-2 w-2 rounded-full bg-red-500" />
              <View className="min-w-0 flex-1">
                <Text size="sm" weight="semibold" numberOfLines={1}>
                  {l.student?.name || l.phone_number}
                </Text>
                <Text size="xs" color="mutedForeground" tabular numberOfLines={1}>
                  {[
                    l.student ? l.phone_number : '',
                    l.retry_count > 0 ? plural(l.retry_count, 'retry', 'retries') : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {l.error_reason ? (
                  <Text size="xs" className={RED_TEXT} numberOfLines={2}>
                    {l.error_reason}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
          <Button
            icon={RotateCw}
            label={retry.isPending ? 'Sending…' : `Retry ${plural(failed.length, 'text')}`}
            disabled={retry.isPending}
            onPress={() => setConfirm(true)}
            className="h-11 rounded-xl"
            testID="sms-send-retry"
          />
          <Text size="xs" color="mutedForeground">
            A wrong number fails again. Fix it on the student&apos;s profile first.
          </Text>
        </Card>
      ) : null}
      {rest.length ? (
        <Card className="gap-2.5 p-4" testID="sms-send-sent">
          <View className="flex-row items-center justify-between">
            <Text size="sm" weight="semibold">
              Sent
            </Text>
            <Text size="xs" color="mutedForeground" tabular>
              {rest.length.toLocaleString()}
            </Text>
          </View>
          {shown.map((l) => (
            <View key={l.id} className="flex-row items-center gap-2.5">
              <View
                className={cn(
                  'h-2 w-2 rounded-full',
                  l.status === 'pending' ? 'bg-amber-500' : 'bg-emerald-500',
                )}
              />
              <View className="min-w-0 flex-1">
                <Text size="sm" numberOfLines={1}>
                  {l.student?.name || l.phone_number}
                </Text>
              </View>
              <Text size="xs" color="mutedForeground" tabular>
                {l.status === 'pending' ? 'Sending' : l.student ? l.phone_number : ''}
              </Text>
            </View>
          ))}
          {rest.length > shown.length ? (
            <Button
              variant="link"
              size="sm"
              label={`Show all ${rest.length.toLocaleString()}`}
              onPress={() => setShowAll(true)}
              className="self-start"
            />
          ) : null}
        </Card>
      ) : null}
      {s.logs.length === 0 ? (
        <Text size="sm" color="mutedForeground">
          No texts in this send.
        </Text>
      ) : null}
      <Text size="xs" color="mutedForeground">
        Sent means the phone operator accepted the text. The SMS provider doesn&apos;t tell us
        whether it reached the phone.
      </Text>
      <ConfirmDialog
        open={confirm}
        title="Send the failed texts again?"
        message={`${plural(failed.length, 'guardian')} get the same text again. This uses credits and can't be undone.`}
        confirmLabel="Send again"
        tone="default"
        busy={retry.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() => retry.mutate()}
      />
    </View>
  );
}

function SentTab({
  wide,
  cw,
  category,
  setCategory,
  status,
  setStatus,
  openId,
  setOpenId,
}: {
  wide: boolean;
  cw: number;
  category: CategoryFilter;
  setCategory: (c: CategoryFilter) => void;
  status: 'all' | 'failed';
  setStatus: (s: 'all' | 'failed') => void;
  openId: number | null;
  setOpenId: (id: number | null) => void;
}) {
  const { sms } = useApi();
  const { resolution } = useTenant();
  const split = wide && cw >= 980;
  const today = todayYmd();
  const yesterday = dayBefore(today);
  const [date, setDate] = useState('');
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => setPage(1), [category, status, date]);

  const params = { category, status, date, page, limit: SEND_LIMIT };
  const q = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-sends', params),
    queryFn: ({ signal }) => sms.sends(params, signal),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const items = q.data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((q.data?.total ?? 0) / SEND_LIMIT));
  const current = openId ?? (split ? (items[0]?.id ?? null) : null);

  if (!split && openId !== null) {
    return (
      <View className="gap-4">
        <Pressable
          onPress={() => setOpenId(null)}
          accessibilityRole="button"
          className="flex-row items-center gap-1.5 self-start py-1"
          testID="sms-send-back"
        >
          <Icon icon={ArrowLeft} size={18} color="foreground" />
          <Text size="sm" weight="semibold">
            Sent texts
          </Text>
        </Pressable>
        <SendDetail key={openId} id={openId} />
      </View>
    );
  }

  const dayLabel =
    date === today
      ? 'Today'
      : date === yesterday
        ? 'Yesterday'
        : date
          ? displayDate(date)
          : 'Any day';
  const filters = (
    <View
      className={cn('gap-3', wide && 'flex-row flex-wrap items-center justify-between')}
      testID="sms-sent-filters"
    >
      <View className="flex-row flex-wrap gap-2">
        <PickChip
          round
          dropdown
          label={dayLabel}
          on={!!date}
          onPress={() => setFiltersOpen(true)}
          testID="sms-filter-day"
        />
        <PickChip
          round
          dropdown
          label={category === 'all' ? 'All kinds' : SEND_CATEGORY_LABELS[category]}
          on={category !== 'all'}
          onPress={() => setFiltersOpen(true)}
          testID="sms-filter-kind"
        />
      </View>
      <SegPick<'all' | 'failed'>
        label="Status"
        fill={!wide}
        options={[
          { value: 'all', label: 'All' },
          { value: 'failed', label: 'Failed' },
        ]}
        value={status}
        onChange={setStatus}
        testID="sms-status"
      />
    </View>
  );

  const list = q.isPending ? (
    <View className="gap-2">
      <Skeleton height={72} />
      <Skeleton height={72} />
      <Skeleton height={72} />
    </View>
  ) : q.isError ? (
    <ErrorState
      title="Couldn't load sent texts."
      message={q.error.message}
      onRetry={() => void q.refetch()}
    />
  ) : items.length === 0 ? (
    <EmptyState
      icon={Inbox}
      message={
        status === 'failed'
          ? 'No failed texts for these filters.'
          : 'Nothing sent for these filters.'
      }
    />
  ) : wide ? (
    <SendTable items={items} current={split ? current : null} onOpen={setOpenId} />
  ) : (
    <View className="gap-2" testID="sms-sends">
      {groupByDay(items).map(({ day, item }) => (
        <Fragment key={item.id}>
          {day ? (
            <View className="pt-2">
              <GroupLabel>{day}</GroupLabel>
            </View>
          ) : null}
          <SendRow s={item} onPress={() => setOpenId(item.id)} />
        </Fragment>
      ))}
    </View>
  );

  const summary = items.length ? (
    <Text size="sm" color="mutedForeground" tabular testID="sms-sends-summary">
      {sendsSummary(items)}
    </Text>
  ) : null;

  return (
    <View className="gap-4">
      {filters}
      {summary}
      {split ? (
        <View className="flex-row items-start gap-5">
          <View className="min-w-0 flex-1 gap-3">
            {list}
            <Pagination page={page} totalPages={totalPages} onPage={setPage} busy={q.isFetching} />
          </View>
          <View className="w-[400px]">
            {current ? (
              <Card className="p-5">
                <SendDetail key={current} id={current} />
              </Card>
            ) : null}
          </View>
        </View>
      ) : (
        <>
          {list}
          <Pagination page={page} totalPages={totalPages} onPage={setPage} busy={q.isFetching} />
        </>
      )}
      <Dialog
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filter sent texts"
        size="md"
        testID="sms-filter-sheet"
        footer={
          <View className="flex-row justify-end gap-2">
            <Button
              variant="ghost"
              label="Clear"
              onPress={() => {
                setDate('');
                setCategory('all');
              }}
            />
            <Button
              label="Show results"
              onPress={() => setFiltersOpen(false)}
              testID="sms-filter-done"
            />
          </View>
        }
      >
        <View className="gap-2">
          <GroupLabel>DAY</GroupLabel>
          <View className="flex-row flex-wrap gap-2">
            {(
              [
                ['Today', today],
                ['Yesterday', yesterday],
                ['Any day', ''],
              ] as const
            ).map(([l, v]) => (
              <PickChip
                key={l}
                round
                label={l}
                on={date === v}
                onPress={() => setDate(v)}
                testID={`sms-day-${l.replace(' ', '-').toLowerCase()}`}
              />
            ))}
          </View>
          <DateInput label="Another day" value={date} onChange={setDate} />
        </View>
        <View className="gap-2">
          <GroupLabel>KIND</GroupLabel>
          <View className="flex-row flex-wrap gap-2">
            {(Object.keys(SEND_CATEGORY_LABELS) as CategoryFilter[]).map((c) => (
              <PickChip
                key={c}
                round
                label={c === 'all' ? 'All kinds' : SEND_CATEGORY_LABELS[c]}
                on={category === c}
                onPress={() => setCategory(c)}
                testID={`sms-filter-${c}`}
              />
            ))}
          </View>
        </View>
      </Dialog>
    </View>
  );
}

// ─── Send a text (to classes) ────────────────────────────────────────────────

function ComposeDialog({
  open,
  onClose,
  balance,
  selfHosted,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  balance: number | null;
  selfHosted: boolean;
  onSent: () => void;
}) {
  const { sms } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const invalidate = useInvalidate();
  const { classes: schoolClasses, label } = useSchoolClasses();
  const [classes, setClasses] = useState<number[]>([]);
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const sorted = [...classes].sort((a, b) => a - b);

  const countQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-student-count', sorted),
    queryFn: ({ signal }) => sms.studentCount(sorted, signal),
    enabled: open && sorted.length > 0,
    placeholderData: keepPreviousData,
  });
  const count = sorted.length ? countQ.data : undefined;
  const cost = bulkCost(count?.withPhone ?? 0, text, counter, balance);
  const parents = count?.withPhone ? plural(count.withPhone, 'guardian') : 'guardians';
  const perText = text ? counter(text) : null;

  const send = useMutation({
    mutationFn: () => sms.sendBulk(sorted, text),
    onSuccess: (r) => {
      toast.success(
        r.failed ? `Sent ${r.sent}, ${r.failed} failed` : `Sent to ${plural(r.sent, 'guardian')}`,
      );
      setConfirm(false);
      setClasses([]);
      setText('');
      invalidate('sms-sends', 'sms-balance', 'sms-usage');
      onSent();
    },
    onError: (e) => {
      setConfirm(false);
      toast.error(mutationErrorMessage(e, "Couldn't send the text"));
    },
  });

  const row = (k: string, v: string, red?: boolean) => (
    <View className="flex-row justify-between gap-3">
      <Text size="sm" color="mutedForeground">
        {k}
      </Text>
      <Text
        size="sm"
        weight="semibold"
        tabular
        color={red ? 'destructive' : undefined}
        className="shrink text-right"
      >
        {v}
      </Text>
    </View>
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Send a text"
      description="One text per student, to the father's number, else the mother's. Placeholders aren't filled in."
      testID="sms-compose-dialog"
      footer={
        <View className="flex-row justify-end gap-2">
          <Button variant="ghost" label="Cancel" onPress={onClose} />
          <Button
            icon={Send}
            label={send.isPending ? 'Sending…' : `Send to ${parents}`}
            disabled={sorted.length === 0 || !text.trim() || send.isPending || cost.tooExpensive}
            onPress={() => setConfirm(true)}
            testID="bulk-send"
          />
        </View>
      }
    >
      <View className="gap-2">
        <GroupLabel>CLASSES</GroupLabel>
        <View className="flex-row flex-wrap gap-2" role="group" aria-label="Classes">
          {schoolClasses.map((c) => (
            <PickChip
              key={c}
              label={label(c)}
              on={classes.includes(c)}
              onPress={() =>
                setClasses((prev) =>
                  prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c],
                )
              }
              testID={`bulk-class-${c}`}
            />
          ))}
        </View>
      </View>
      <View className="gap-2">
        <GroupLabel>MESSAGE</GroupLabel>
        <Input
          accessibilityLabel="Message"
          multiline
          rows={6}
          placeholder="Type your message…"
          value={text}
          onChangeText={setText}
          testID="bulk-message"
        />
        {perText ? (
          <View className="flex-row items-center justify-between gap-2">
            <Text size="xs" color="mutedForeground" tabular>
              {`${perText.length} characters · ${textLanguage(text)}`}
            </Text>
            <Pill
              label={`${credits(perText.count)} per guardian`}
              tone={perText.count > 1 ? 'amber' : 'grey'}
            />
          </View>
        ) : null}
      </View>
      {sorted.length > 0 ? (
        countQ.isPending && !count ? (
          <Skeleton height={80} />
        ) : count ? (
          <View
            className="gap-2 rounded-xl bg-slate-100 p-3.5 dark:bg-slate-800"
            testID="bulk-cost"
          >
            {row(
              'Guardians reached',
              `${count.withPhone.toLocaleString()} of ${count.totalStudents.toLocaleString()}`,
            )}
            {row('Credits needed', text ? cost.credits.toLocaleString() : '—', cost.tooExpensive)}
            {row(
              'Left after sending',
              balance != null && text ? (balance - cost.credits).toLocaleString() : '—',
              cost.tooExpensive,
            )}
            {count.totalStudents > count.withPhone ? (
              <Text size="xs" color="mutedForeground">
                {`${plural(count.totalStudents - count.withPhone, 'student')} have no guardian number.`}
              </Text>
            ) : null}
            {cost.tooExpensive ? (
              <Text size="xs" color="destructive">
                Not enough texts left ({balance?.toLocaleString()}).{' '}
                {selfHosted ? 'Top up with your provider first.' : 'Request more first.'}
              </Text>
            ) : null}
          </View>
        ) : null
      ) : null}
      <ConfirmDialog
        open={confirm}
        title="Send this text?"
        message={`${sorted.map((c) => label(c)).join(', ')}: ${parents}, ${cost.credits.toLocaleString()} credits. This can't be undone.`}
        confirmLabel="Send"
        tone="default"
        busy={send.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() => send.mutate()}
      />
    </Dialog>
  );
}

// ─── Request more texts ──────────────────────────────────────────────────────

function TopupDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { sms } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const invalidate = useInvalidate();
  const today = todayYmd();
  const [amount, setAmount] = useState<number>(1000);
  const [note, setNote] = useState('');
  const usageQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-usage', 90),
    queryFn: ({ signal }) => sms.usage(90, signal),
    enabled: open,
    staleTime: 60_000,
  });
  const perDay = useMemo(() => usageModel(usageQ.data ?? [], 30, today).avg, [usageQ.data, today]);

  const request = useMutation({
    mutationFn: (n: number) => sms.requestTopup(n, note),
    onSuccess: (r) => {
      toast.success(`Asked for ${r.amount.toLocaleString()} more texts`);
      setNote('');
      invalidate('sms-topups');
      onClose();
    },
    onError: (e) => toast.error(mutationErrorMessage(e, "Couldn't send the request")),
  });

  const tile = (n: number) => {
    const on = amount === n;
    return (
      <Pressable
        key={n}
        role="radio"
        aria-checked={on}
        accessibilityState={{ selected: on }}
        onPress={() => setAmount(n)}
        className={cn(
          'min-h-[68px] flex-1 justify-center gap-0.5 rounded-[14px] border p-3',
          on ? 'bg-primary border-primary' : 'bg-card border-slate-300 dark:border-slate-600',
        )}
        testID={`sms-topup-${n}`}
      >
        <Text size="lg" weight="bold" tabular color={on ? 'primaryForeground' : undefined}>
          {n.toLocaleString()}
        </Text>
        <Text size="xs" color={on ? 'primaryForeground' : 'mutedForeground'}>
          {perDay > 0 ? `About ${plural(Math.round(n / perDay), 'school day')}` : 'texts'}
        </Text>
      </Pressable>
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Request more texts"
      description="The platform team adds them to your balance once they approve."
      size="md"
      testID="sms-topup-dialog"
      footer={
        <View className="flex-row justify-end gap-2">
          <Button variant="ghost" label="Cancel" onPress={onClose} />
          <Button
            label={
              request.isPending ? 'Sending…' : `Send request for ${amount.toLocaleString()} texts`
            }
            disabled={request.isPending}
            onPress={() => request.mutate(amount)}
            testID="sms-topup-submit"
          />
        </View>
      }
    >
      <View className="gap-2" role="radiogroup" aria-label="How many texts">
        <GroupLabel>HOW MANY TEXTS</GroupLabel>
        <View className="flex-row gap-2.5">{TOPUP_PRESETS.slice(0, 2).map(tile)}</View>
        <View className="flex-row gap-2.5">{TOPUP_PRESETS.slice(2).map(tile)}</View>
        <Text size="xs" color="mutedForeground">
          {priceLine(amount)}
        </Text>
      </View>
      <View className="gap-2">
        <GroupLabel>NOTE FOR THE PLATFORM</GroupLabel>
        <Input
          accessibilityLabel="Note for the platform (optional)"
          multiline
          rows={3}
          value={note}
          onChangeText={setNote}
          placeholder="Optional"
          testID="sms-topup-note"
        />
      </View>
    </Dialog>
  );
}

// ─── Automatic texts ─────────────────────────────────────────────────────────

const INSERT_TOKENS = [
  { id: CORE_TOKENS[0] as string, label: 'Student name' },
  ...ELECTIVE_TOKENS.map((t) => ({ id: t.id as string, label: t.label })),
];

/** Text box, Insert chips, character count and preview for one automatic text. */
function TemplateEditor({
  text,
  setText,
  sample,
  inline,
  onSave,
  onCancel,
  testID,
}: {
  text: string;
  setText: (v: string) => void;
  sample: SmsTemplateValues;
  /** Laptop: box and preview side by side, with its own Save and Cancel. */
  inline: boolean;
  onSave: () => void;
  onCancel: () => void;
  testID: string;
}) {
  const [sel, setSel] = useState<{ start: number; end: number } | null>(null);
  const filled = fillSmsTemplate(text, sample);
  const c = counter(filled || ' ');
  const insert = (tok: string) => {
    const at = sel ?? { start: text.length, end: text.length };
    const before = text.slice(0, at.start);
    const pad = before && !/\s$/.test(before) ? ' ' : '';
    setText(`${before}${pad}${tok}${text.slice(at.end)}`);
    const caret = before.length + pad.length + tok.length;
    setSel({ start: caret, end: caret });
  };
  const box = (
    <View className="gap-2">
      <Input
        accessibilityLabel="Text"
        multiline
        rows={5}
        value={text}
        onChangeText={setText}
        onSelectionChange={(e) => setSel(e.nativeEvent.selection)}
        testID={`${testID}-input`}
      />
      <View className="flex-row items-center justify-between gap-2">
        <Text size="xs" color="mutedForeground" tabular>
          {`${filled.length} characters`}
        </Text>
        <Pill label={`${credits(c.count)} per text`} tone={c.count > 1 ? 'amber' : 'grey'} />
      </View>
      <GroupLabel>INSERT</GroupLabel>
      <View className="flex-row flex-wrap gap-2">
        {INSERT_TOKENS.map((t) => (
          <PickChip
            key={t.id}
            round
            label={t.label}
            on={false}
            onPress={() => insert(t.id)}
            testID={`${testID}-insert-${t.id.slice(1, -1)}`}
          />
        ))}
      </View>
      <Text size="xs" color="mutedForeground">
        Every text needs Student name. Anything else you insert must be in all three texts, in both
        languages.
      </Text>
    </View>
  );
  const preview = (
    <View className="gap-2">
      <GroupLabel>PREVIEW</GroupLabel>
      <Bubble testID={`${testID}-preview`}>{filled || ' '}</Bubble>
      <Text size="xs" color="mutedForeground">
        With a sample student.
      </Text>
    </View>
  );
  if (!inline) {
    return (
      <View className="gap-4">
        {box}
        {preview}
      </View>
    );
  }
  return (
    <View className="flex-row items-start gap-4" testID={testID}>
      <View className="min-w-0 flex-1">{box}</View>
      <View className="min-w-0 flex-1 gap-3">
        {preview}
        <View className="flex-row gap-2">
          <Button size="sm" label="Save text" onPress={onSave} testID="template-save" />
          <Button size="sm" variant="ghost" label="Cancel" onPress={onCancel} />
        </View>
      </View>
    </View>
  );
}

function AutomaticTab({
  wide,
  cw,
  draft,
  setDraft,
  errors,
  setErrors,
  schoolName,
}: {
  wide: boolean;
  cw: number;
  draft: SmsSettings;
  setDraft: (patch: Partial<SmsSettings>) => void;
  errors: Partial<Record<AnyTemplateField, string>>;
  setErrors: (e: Partial<Record<AnyTemplateField, string>>) => void;
  schoolName: string;
}) {
  const { sms } = useApi();
  const toast = useToast();
  const invalidate = useInvalidate();
  const twoCols = wide && cw >= 900;
  const pad = wide ? 'p-5' : 'p-4';
  const [editing, setEditing] = useState<TemplateField | null>(null);
  const [editText, setEditText] = useState('');
  const [phone, setPhone] = useState('');
  const [testErrors, setTestErrors] = useState<{ phoneNumber?: string; message?: string }>({});
  const lang = draft.language;
  const sample = { ...SAMPLE_SMS_VALUES, school_name: schoolName };
  const otherNote = otherLanguageNote(errors, lang);
  const absentTest = fillSmsTemplate(draft[langField('absent_template', lang)] ?? '', sample);
  const editingT = TEMPLATES.find((t) => t.field === editing) ?? null;

  const test = useMutation({
    mutationFn: (v: { phone: string; message: string }) => sms.sendTest(v.phone, v.message),
    onSuccess: () => {
      toast.success('Test text sent');
      setTestErrors({});
      invalidate('sms-balance', 'sms-usage', 'sms-sends');
    },
    onError: (e) => toast.error(mutationErrorMessage(e, "Couldn't send the test text")),
  });
  const sendTest = () => {
    const v = testSmsErrors(phone, absentTest, PHONE_NUMBER);
    setTestErrors(v.errors);
    if (Object.keys(v.errors).length === 0) test.mutate({ phone: v.phone, message: v.message });
  };

  const openEdit = (field: TemplateField) => {
    setEditText(draft[langField(field, lang)] ?? '');
    setEditing(field);
  };
  const saveEdit = () => {
    if (!editingT) return;
    const field = langField(editingT.field, lang);
    const next = { ...draft, [field]: editText };
    setDraft({ [field]: editText });
    setErrors({ ...errors, [field]: templateError(editingT, next, initialRequired(next), lang) });
    setEditing(null);
  };

  const master = (
    <Card className={pad}>
      <View className="flex-row items-center gap-3">
        <View className="min-w-0 flex-1">
          <Text size="base" weight="semibold">
            Automatic attendance texts
          </Text>
          <Text size="sm" color="mutedForeground">
            Go out when a teacher submits attendance, and from the Ran away page.
          </Text>
        </View>
        <Switch
          on={draft.is_active}
          onChange={(on) => {
            setDraft({ is_active: on });
            if (!on) setErrors({});
          }}
          label="Automatic attendance texts"
          testID="sms-master"
        />
      </View>
    </Card>
  );

  const language = (
    <Card className={cn('gap-2.5', pad)}>
      <Text size="base" weight="semibold">
        Text language
      </Text>
      <SegPick<SmsLanguage>
        label="Text language"
        fill
        options={[
          { value: 'en', label: LANGUAGE_LABELS.en },
          { value: 'bn', label: 'বাংলা' },
        ]}
        value={lang}
        onChange={(l) => {
          setDraft({ language: l });
          setEditing(null);
        }}
        testID="sms-language"
      />
      <Text size="xs" color="mutedForeground">
        Bangla texts use more credits: one credit holds 70 Bangla letters, or 160 English ones.
      </Text>
    </Card>
  );

  const other = otherNote ? (
    <Card tone="amber" className={cn('gap-1', pad)}>
      <CardTitle title="Check the other language" sub={otherNote} />
    </Card>
  ) : null;

  const rules = (
    <Card className={cn('overflow-hidden', !draft.is_active && 'opacity-50')} testID="sms-rules">
      <View className={cn('pb-3', wide ? 'px-5 pt-5' : 'px-4 pt-4')}>
        <CardTitle
          title="Texts guardians get"
          sub={`In ${LANGUAGE_LABELS[lang]}. Tap Edit text to change one.`}
        />
      </View>
      {TEMPLATES.map((t) => {
        const field = langField(t.field, lang);
        const text = draft[field] ?? '';
        const filled = fillSmsTemplate(text, sample);
        const err = errors[field];
        const on = draft[t.toggle];
        const inlineEdit = twoCols && editing === t.field;
        return (
          <View
            key={field}
            className={cn('border-border gap-3 border-t py-4', wide ? 'px-5' : 'px-4')}
            testID={`template-${field}`}
          >
            <View className="flex-row items-start gap-3">
              <View className={cn('mt-1.5 h-2.5 w-2.5 rounded-full', t.dot)} />
              <View className="min-w-0 flex-1">
                <Text size="sm" weight="semibold">
                  {t.title}
                </Text>
                <Text size="xs" color="mutedForeground">
                  {t.description}
                </Text>
              </View>
              <Switch
                on={on}
                onChange={(next) => {
                  setDraft({ [t.toggle]: next });
                  if (!next) {
                    setErrors({
                      ...errors,
                      [t.field]: undefined,
                      [langField(t.field, 'bn')]: undefined,
                    });
                  }
                }}
                label={`Send the ${t.title} text`}
                testID={`template-toggle-${t.field}`}
              />
            </View>
            {inlineEdit ? (
              <TemplateEditor
                text={editText}
                setText={setEditText}
                sample={sample}
                inline
                onSave={saveEdit}
                onCancel={() => setEditing(null)}
                testID={`template-edit-${field}`}
              />
            ) : (
              <>
                <View className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900">
                  <Text size="sm" color={filled ? undefined : 'mutedForeground'}>
                    {filled || (lang === 'bn' ? 'Uses the built-in Bangla text.' : 'No text yet.')}
                  </Text>
                </View>
                <View className="flex-row items-center justify-between gap-2">
                  <Text size="xs" color="mutedForeground" tabular>
                    {filled ? `${credits(counter(filled).count)} per text` : ''}
                  </Text>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={Pencil}
                    label="Edit text"
                    onPress={() => openEdit(t.field)}
                    testID={`template-open-${field}`}
                  />
                </View>
              </>
            )}
            <Note error={err} />
          </View>
        );
      })}
    </Card>
  );

  const testCard = (
    <Card className={cn('gap-2.5', pad)} testID="sms-test-card">
      <Text size="base" weight="semibold">
        Send a test text
      </Text>
      <View className="flex-row gap-2">
        <View className="min-w-0 flex-1">
          <Input
            accessibilityLabel="Phone number"
            keyboardType="phone-pad"
            placeholder="017XXXXXXXX"
            value={phone}
            onChangeText={(v) => {
              setPhone(v);
              if (testErrors.phoneNumber) setTestErrors({ ...testErrors, phoneNumber: undefined });
            }}
            testID="test-phone"
          />
        </View>
        <Button
          icon={Send}
          label={test.isPending ? 'Sending…' : 'Send'}
          disabled={test.isPending}
          onPress={sendTest}
          testID="test-send"
        />
      </View>
      <Note
        error={
          testErrors.phoneNumber ??
          (testErrors.message ? 'The Absent text is empty. Add one first.' : undefined)
        }
        hint={`Sends the Absent text with a sample student. Uses ${credits(
          absentTest ? counter(absentTest).count : 1,
        )}.`}
      />
    </Card>
  );

  const editSheet = (
    <Dialog
      open={editingT !== null && !twoCols}
      onClose={() => setEditing(null)}
      title={editingT ? `${editingT.title} text` : 'Edit text'}
      description={`${LANGUAGE_LABELS[lang]} · ${editingT?.description ?? ''}`}
      testID="sms-template-sheet"
      footer={
        <View className="flex-row justify-end gap-2">
          <Button variant="ghost" label="Cancel" onPress={() => setEditing(null)} />
          <Button label="Save text" onPress={saveEdit} testID="template-save" />
        </View>
      }
    >
      {editingT ? (
        <TemplateEditor
          text={editText}
          setText={setEditText}
          sample={sample}
          inline={false}
          onSave={saveEdit}
          onCancel={() => setEditing(null)}
          testID={`template-edit-${langField(editingT.field, lang)}`}
        />
      ) : null}
    </Dialog>
  );

  if (twoCols) {
    return (
      <View className="flex-row items-start gap-5">
        <View className="min-w-0 flex-1 gap-5">
          {master}
          {language}
          {other}
          {testCard}
        </View>
        <View className="min-w-0 flex-[1.6] gap-5">{rules}</View>
        {editSheet}
      </View>
    );
  }
  return (
    <View className={wide ? 'gap-5' : 'gap-3.5'}>
      {master}
      {language}
      {other}
      {rules}
      {testCard}
      {editSheet}
    </View>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export function SmsScreen() {
  const pull = usePullRefresh();
  const { sms, attendance } = useApi();
  const { resolution } = useTenant();
  const queryClient = useQueryClient();
  const toast = useToast();
  const invalidate = useInvalidate();
  const wide = useMinWidth('md');
  const { width: cw, onLayout } = useContentWidth();
  const today = todayYmd();
  // ?tab=automatic opens on a tab (the admin home's "Turn on attendance SMS" step links there).
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(() => asTab(tabParam));
  useEffect(() => {
    if (tabParam) setTab(asTab(tabParam));
  }, [tabParam]);
  const [sentCategory, setSentCategory] = useState<CategoryFilter>('all');
  const [sentStatus, setSentStatus] = useState<'all' | 'failed'>('all');
  const [openSend, setOpenSend] = useState<number | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [topupOpen, setTopupOpen] = useState(false);

  const balanceKey = privateQueryKey(resolution.tenantKey, 'sms-balance');
  const balanceQ = useQuery({
    queryKey: balanceKey,
    queryFn: ({ signal }) => sms.balance(signal),
    staleTime: 60_000,
  });
  const balance = balanceQ.data?.estimatedSms ?? null;
  const selfHosted = balanceQ.data?.selfHosted ?? false;

  // Failed today: the red count on the Sent tab, the failed row and the laptop list.
  const failedParams = failedTodayParams(today);
  const failedQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-sends', failedParams),
    queryFn: ({ signal }) => sms.sends(failedParams, signal),
    staleTime: 60_000,
  });
  const failedSends = failedQ.data?.items ?? [];
  const failedToday = failedSends.reduce((s, x) => s + x.counts.failed, 0);

  const topupsQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-topups'),
    queryFn: ({ signal }) => sms.topups(signal),
    staleTime: 60_000,
  });
  const topups = topupsQ.data ?? [];
  const waiting = topups.some((t) => t.status === 'pending');

  const publicQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-settings-public'),
    queryFn: ({ signal }) => attendance.smsSettings(signal),
    staleTime: 5 * 60_000,
  });
  const schoolName = publicQ.data?.school_name ?? '';

  // Settings draft (null until loaded; reloaded after Discard / Save).
  const settingsQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-settings'),
    queryFn: ({ signal }) => sms.settings(signal),
  });
  const [draft, setDraftState] = useState<SmsSettings | null>(null);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<AnyTemplateField, string>>>({});
  useEffect(() => {
    if (settingsQ.data && !dirty) {
      setDraftState(settingsQ.data);
      setErrors({});
    }
  }, [settingsQ.data, dirty]);
  const setDraft = (patch: Partial<SmsSettings>) => {
    setDirty(true);
    setDraftState((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const saveSettings = useMutation({
    mutationFn: (v: { s: SmsSettings; required: string[] }) => sms.saveSettings(v.s, v.required),
    onSuccess: () => {
      toast.success('Automatic texts saved');
      setDirty(false);
      invalidate('sms-settings', 'sms-settings-public');
    },
    onError: (e) => toast.error(mutationErrorMessage(e, "Couldn't save automatic texts")),
  });
  const submitSettings = () => {
    if (!draft) return;
    // Placeholders used in the texts are the ones every text must have (the server checks it).
    const required = initialRequired(draft);
    const e = settingsErrors(draft, required);
    setErrors(e);
    if (Object.keys(e).length === 0) saveSettings.mutate({ s: draft, required });
  };

  const footer =
    tab === 'automatic' && dirty ? (
      <ActionBar label="Unsaved changes" testID="sms-unsaved">
        <Button variant="ghost" size="sm" label="Discard" onPress={() => setDirty(false)} />
        <Button
          size="sm"
          label={saveSettings.isPending ? 'Saving…' : 'Save'}
          disabled={saveSettings.isPending}
          onPress={submitSettings}
          testID="sms-save"
        />
      </ActionBar>
    ) : null;

  const showFailed = () => {
    setSentCategory('all');
    setSentStatus('failed');
    setOpenSend(null);
    setTab('sent');
  };

  return (
    <PageLayout
      title="SMS"
      {...pull}
      actions={
        <Button
          variant="outline"
          size="sm"
          icon={RefreshCw}
          label="Refresh"
          disabled={balanceQ.isFetching}
          onPress={() => {
            void queryClient.invalidateQueries({ queryKey: balanceKey });
            invalidate('sms-usage', 'sms-sends', 'sms-topups', 'sms-send');
          }}
        />
      }
      footer={footer}
    >
      <View onLayout={onLayout} className={wide ? 'gap-5' : 'gap-4'}>
        <SectionTabs<Tab>
          wide={wide}
          tabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'sent', label: 'Sent', badge: failedToday },
            { id: 'automatic', label: 'Automatic texts' },
          ]}
          value={tab}
          onChange={(t) => {
            setTab(t);
            if (t !== 'sent') setOpenSend(null);
          }}
          right={
            <>
              {selfHosted ? null : (
                <Button
                  variant="outline"
                  size="sm"
                  icon={Plus}
                  label="Request more texts"
                  disabled={waiting}
                  onPress={() => setTopupOpen(true)}
                  testID="sms-request-more-top"
                />
              )}
              <Button
                size="sm"
                icon={Send}
                label="Send a text"
                onPress={() => setComposeOpen(true)}
                testID="sms-compose-top"
              />
            </>
          }
          testID="sms-tab"
        />
        {tab === 'overview' ? (
          <OverviewTab
            wide={wide}
            cw={cw}
            balance={balance}
            balanceLoading={balanceQ.isPending}
            selfHosted={selfHosted}
            settings={settingsQ.data}
            topups={topups}
            topupsLoading={topupsQ.isPending}
            failedSends={failedSends}
            onTurnOn={() => {
              if (draft && !draft.is_active) setDraft({ is_active: true });
              setTab('automatic');
            }}
            onRequest={() => setTopupOpen(true)}
            onCompose={() => setComposeOpen(true)}
            onFailed={showFailed}
            onOpenSend={(id) => {
              setSentCategory('all');
              setSentStatus('failed');
              setOpenSend(id);
              setTab('sent');
            }}
          />
        ) : tab === 'sent' ? (
          <SentTab
            wide={wide}
            cw={cw}
            category={sentCategory}
            setCategory={setSentCategory}
            status={sentStatus}
            setStatus={setSentStatus}
            openId={openSend}
            setOpenId={setOpenSend}
          />
        ) : draft ? (
          <AutomaticTab
            wide={wide}
            cw={cw}
            draft={draft}
            setDraft={setDraft}
            errors={errors}
            setErrors={setErrors}
            schoolName={schoolName}
          />
        ) : settingsQ.isError ? (
          <ErrorState
            title="Couldn't load automatic texts. Refresh to try again."
            message={settingsQ.error.message}
            onRetry={() => void settingsQ.refetch()}
          />
        ) : (
          <View className="gap-4">
            <Skeleton height={64} />
            <Skeleton height={160} />
            <Skeleton height={160} />
          </View>
        )}
      </View>
      <ComposeDialog
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        balance={balance}
        selfHosted={selfHosted}
        onSent={() => {
          setComposeOpen(false);
          setSentCategory('bulk');
          setSentStatus('all');
          setOpenSend(null);
          setTab('sent');
        }}
      />
      <TopupDialog open={topupOpen} onClose={() => setTopupOpen(false)} />
    </PageLayout>
  );
}
