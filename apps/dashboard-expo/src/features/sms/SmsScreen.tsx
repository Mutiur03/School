/**
 * SMS management, three tabs:
 * - Overview: the balance and how long it lasts, failed texts today, credits used (7 / 30 / 90
 *   days, stacked by kind), four counts, and requests for more texts.
 * - Sent: every send (an attendance run for a class, a message to classes, a test) with its
 *   sent / failed counts. Phones open a send in a sheet; wide screens show it beside the list.
 *   Failed texts of a send can be sent again after a confirmation.
 * - Automatic texts: the master switch, English or Bangla, the three attendance texts with
 *   placeholders, a preview with a sample student and a test text.
 * Retry, "Send a text" and the test text send real messages (credits); each needs a press and,
 * for a send to classes or a retry, a confirmation. Every endpoint is admin only and tenant
 * scoped on the server.
 */
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { calculateSMSCount, PHONE_NUMBER } from '@school/shared-schemas';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { ActionBar } from '@/components/ui/ActionBar';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DateInput } from '@/components/ui/DateInput';
import { Dialog } from '@/components/ui/Dialog';
import { BarChart3, Inbox, Plus, RefreshCw, RotateCw, Send, Settings } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Pagination } from '@/components/ui/Pagination';
import { SectionCard } from '@/components/ui/SectionCard';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { Tabs } from '@/components/ui/Tabs';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage, plural } from '@/features/admin/errors';
import { todayYmd } from '@/features/holidays/model';
import {
  ELECTIVE_TOKENS,
  LANGUAGE_LABELS,
  SAMPLE_SMS_VALUES,
  STATUS_LABELS,
  TEMPLATES,
  bulkCost,
  displayDate,
  estimateLine,
  fillSmsTemplate,
  initialRequired,
  langField,
  otherLanguageNote,
  settingsErrors,
  templateError,
  testSmsErrors,
  type AnyTemplateField,
  type SmsCounter,
} from '@/features/sms/model';
import {
  SEND_CATEGORY_LABELS,
  TOPUP_PRESETS,
  TOPUP_STATUS_LABELS,
  balanceState,
  creditsLine,
  priceLine,
  sendSummary,
  sendTone,
  sentAtLabel,
  sentByLine,
  topupAmount,
  usageModel,
  type SendTone,
} from '@/features/sms/overview-model';
import { UsageChart } from '@/features/sms/UsageChart';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import type { SmsLanguage, SmsSend, SmsSendCategory, SmsSettings, SmsTopupStatus } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';

type Tab = 'overview' | 'sent' | 'automatic';
type CategoryFilter = SmsSendCategory | 'all';
const counter: SmsCounter = calculateSMSCount;
const SEND_LIMIT = 20;
const STATUS_BADGE = { sent: 'approved', failed: 'rejected', pending: 'pending' } as const;
const TOPUP_BADGE: Record<SmsTopupStatus, 'pending' | 'approved' | 'rejected'> = {
  pending: 'pending',
  approved: 'approved',
  declined: 'rejected',
};
const TONE_DOT: Record<SendTone, string> = {
  failed: 'bg-red-500',
  pending: 'bg-amber-500',
  sent: 'bg-emerald-500',
};

function useInvalidate() {
  const queryClient = useQueryClient();
  const { resolution } = useTenant();
  return (...keys: string[]) => {
    for (const k of keys) {
      void queryClient.invalidateQueries({ queryKey: privateQueryKey(resolution.tenantKey, k) });
    }
  };
}

function Estimate({ text, suffix }: { text: string; suffix?: string }) {
  const line = estimateLine(text, counter, suffix);
  return line ? (
    <Text size="xs" color="mutedForeground" tabular>
      {line}
    </Text>
  ) : null;
}

function Textarea({
  value,
  onChange,
  label,
  rows,
  placeholder,
  disabled,
  testID,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  rows: number;
  placeholder?: string;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Input
      accessibilityLabel={label}
      multiline
      rows={rows}
      placeholder={placeholder}
      value={value}
      onChangeText={onChange}
      editable={!disabled}
      testID={testID}
    />
  );
}

/** Two to four options side by side (language, All / Has failed). */
function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  testID,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  testID?: string;
}) {
  return (
    <View
      className="bg-muted flex-row self-start rounded-lg p-0.5"
      role="radiogroup"
      aria-label={label}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            role="radio"
            aria-checked={on}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            className={cn('rounded-md px-3 py-1.5', on && 'bg-background')}
            testID={testID ? `${testID}-${o.value}` : undefined}
          >
            <Text
              size="sm"
              weight={on ? 'semibold' : 'medium'}
              color={on ? undefined : 'mutedForeground'}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function FilterChip({
  label,
  on,
  onPress,
  testID,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      role="button"
      aria-pressed={on}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={cn(
        'h-8 justify-center rounded-full border px-3',
        on ? 'bg-primary border-primary' : 'border-border hover:bg-muted',
      )}
      testID={testID}
    >
      <Text size="sm" weight="medium" color={on ? 'primaryForeground' : undefined}>
        {label}
      </Text>
    </Pressable>
  );
}

function Banner({
  tone,
  title,
  message,
  action,
  onPress,
  testID,
}: {
  tone: 'warning' | 'danger';
  title: string;
  message: string;
  action?: string;
  onPress?: () => void;
  testID?: string;
}) {
  const body = (
    <View
      className={cn(
        'flex-row items-center gap-3 rounded-xl border p-3',
        tone === 'danger'
          ? 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40'
          : 'border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40',
      )}
    >
      <View className="min-w-0 flex-1">
        <Text size="sm" weight="semibold">
          {title}
        </Text>
        <Text size="xs" color="mutedForeground">
          {message}
        </Text>
      </View>
      {action ? <Button size="sm" variant="outline" label={action} onPress={onPress} /> : null}
    </View>
  );
  return onPress && !action ? (
    <Pressable onPress={onPress} accessibilityRole="button" testID={testID}>
      {body}
    </Pressable>
  ) : (
    <View testID={testID}>{body}</View>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View className="border-border bg-card min-w-[130px] flex-1 basis-[45%] gap-0.5 rounded-xl border p-3">
      <Text size="xs" color="mutedForeground">
        {label}
      </Text>
      <Text size="xl" weight="semibold" tabular>
        {value}
      </Text>
      {sub ? (
        <Text size="xs" color="mutedForeground">
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

// ─── Overview ────────────────────────────────────────────────────────────────

function OverviewTab({
  balance,
  balanceLoading,
  selfHosted,
  settings,
  onTurnOn,
  onRequest,
  onCompose,
  onFailed,
}: {
  balance: number | null;
  balanceLoading: boolean;
  /** Own gateway: the school pays its provider, so there is nothing to request from the platform. */
  selfHosted: boolean;
  settings: SmsSettings | undefined;
  onTurnOn: () => void;
  onRequest: () => void;
  onCompose: () => void;
  onFailed: () => void;
}) {
  const { sms } = useApi();
  const { resolution } = useTenant();
  const today = todayYmd();
  const wide = useMinWidth('lg');

  const usageQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-usage', 90),
    queryFn: ({ signal }) => sms.usage(90, signal),
    staleTime: 60_000,
  });
  const failedParams = {
    category: 'all',
    status: 'failed',
    date: today,
    page: 1,
    limit: 100,
  } as const;
  const failedQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-sends', failedParams),
    queryFn: ({ signal }) => sms.sends(failedParams, signal),
    staleTime: 60_000,
  });
  const topupsQ = useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'sms-topups'),
    queryFn: ({ signal }) => sms.topups(signal),
    staleTime: 60_000,
  });

  const month = useMemo(() => usageModel(usageQ.data ?? [], 30, today), [usageQ.data, today]);
  const todayUsed = usageQ.data?.find((d) => d.date.slice(0, 10) === today)?.count ?? 0;
  const failedSends = failedQ.data?.items ?? [];
  const failedToday = failedSends.reduce((s, x) => s + x.counts.failed, 0);
  const state = balanceState(balance, month.avg);
  const low = state.tone === 'low' || state.tone === 'empty';
  const topups = topupsQ.data ?? [];
  const waiting = topups.find((t) => t.status === 'pending');
  const nothingYet =
    usageQ.isSuccess && usageQ.data.every((d) => d.count === 0) && failedSends.length === 0;

  const balanceCard = (
    <SectionCard testID="sms-balance-card">
      <View className="gap-3">
        <View className="flex-row items-center justify-between gap-2">
          <Text size="sm" weight="semibold">
            Texts left
          </Text>
          {low ? (
            <StatusBadge status="rejected" label={state.tone === 'empty' ? 'Empty' : 'Low'} />
          ) : state.tone === 'ok' ? (
            <StatusBadge status="approved" label="Enough" />
          ) : null}
        </View>
        {balanceLoading ? (
          <Skeleton height={40} />
        ) : (
          <Text size="2xl" weight="semibold" tabular className="text-4xl" testID="sms-balance">
            {balance != null ? balance.toLocaleString() : '—'}
          </Text>
        )}
        <Text size="sm" color={low ? 'destructive' : 'mutedForeground'}>
          {state.line}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {selfHosted ? null : (
            <Button
              icon={Plus}
              label="Request more"
              variant={low ? 'default' : 'outline'}
              disabled={!!waiting}
              onPress={onRequest}
              testID="sms-request-more"
            />
          )}
          <Button
            icon={Send}
            variant="outline"
            label="Send a text"
            onPress={onCompose}
            testID="sms-compose"
          />
        </View>
        {selfHosted ? (
          <Text size="xs" color="mutedForeground" testID="sms-self-hosted">
            You use your own SMS gateway. Top up with your provider.
          </Text>
        ) : null}
        {!selfHosted && waiting ? (
          <Text size="xs" color="mutedForeground" testID="sms-topup-waiting">
            {`You asked for ${waiting.amount.toLocaleString()} more texts on ${displayDate(
              waiting.created_at,
            )}. They are added once the platform approves.`}
          </Text>
        ) : null}
      </View>
    </SectionCard>
  );

  const kpis = (
    <View className="flex-row flex-wrap gap-3" testID="sms-kpis">
      <Kpi label="Used today" value={todayUsed.toLocaleString()} sub="credits" />
      <Kpi
        label="Usual school day"
        value={Math.round(month.avg).toLocaleString()}
        sub="last 30 days"
      />
      <Kpi label="Last 30 days" value={month.total.toLocaleString()} sub="credits" />
      <Kpi
        label="Failed today"
        value={failedToday.toLocaleString()}
        sub={failedToday ? 'open Sent to retry' : 'none'}
      />
    </View>
  );

  const topupList = selfHosted ? null : (
    <SectionCard title="Requests for more texts" testID="sms-topups">
      {topupsQ.isPending ? (
        <Skeleton height={60} />
      ) : topups.length === 0 ? (
        <Text size="sm" color="mutedForeground">
          No requests yet. Use Request more when the balance runs low.
        </Text>
      ) : (
        <View className="gap-2">
          {topups.slice(0, 5).map((t) => (
            <View key={t.id} className="flex-row items-center justify-between gap-3">
              <View className="min-w-0 flex-1">
                <Text size="sm" weight="medium" tabular>
                  {t.amount.toLocaleString()} texts
                </Text>
                <Text size="xs" color="mutedForeground" numberOfLines={1}>
                  {[displayDate(t.created_at), t.requested_by_name, t.decision_note]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <StatusBadge status={TOPUP_BADGE[t.status]} label={TOPUP_STATUS_LABELS[t.status]} />
            </View>
          ))}
        </View>
      )}
    </SectionCard>
  );

  const banners = (
    <>
      {settings && !settings.is_active ? (
        <Banner
          tone="warning"
          title="Automatic attendance texts are off"
          message="Guardians get no absent alerts."
          action="Turn on"
          onPress={onTurnOn}
          testID="sms-off-banner"
        />
      ) : null}
      {failedToday > 0 ? (
        <Banner
          tone="danger"
          title={`${plural(failedToday, 'text')} failed today`}
          message={`From ${plural(failedSends.length, 'send')}. Tap to see who and retry.`}
          onPress={onFailed}
          testID="sms-failed-banner"
        />
      ) : null}
    </>
  );

  if (nothingYet) {
    return (
      <View className="gap-4">
        {banners}
        {balanceCard}
        <SectionCard testID="sms-empty">
          <EmptyState
            icon={Inbox}
            title="No texts sent yet"
            message="Two steps get guardians their first absent alert: turn on automatic texts, then take attendance."
            action={<Button label="Set up automatic texts" onPress={onTurnOn} />}
          />
        </SectionCard>
        {topupList}
      </View>
    );
  }

  const chart = <UsageChart days={usageQ.data} today={today} loading={usageQ.isPending} />;

  return wide ? (
    <View className="gap-4">
      {banners}
      <View className="flex-row gap-4">
        <View className="w-[340px] gap-4">
          {balanceCard}
          {topupList}
        </View>
        <View className="min-w-0 flex-1 gap-4">
          {chart}
          {kpis}
        </View>
      </View>
    </View>
  ) : (
    <View className="gap-4">
      {banners}
      {balanceCard}
      {chart}
      {kpis}
      {topupList}
    </View>
  );
}

// ─── Sent ────────────────────────────────────────────────────────────────────

function SendRow({ s, on, onPress }: { s: SmsSend; on: boolean; onPress: () => void }) {
  const tone = sendTone(s.counts);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      className={cn(
        'border-border flex-row items-start gap-3 border-b px-3 py-3',
        on ? 'bg-muted' : 'hover:bg-muted/50',
      )}
      testID={`sms-send-${s.id}`}
    >
      <View className={cn('mt-1.5 h-2 w-2 rounded-full', TONE_DOT[tone])} />
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-center justify-between gap-2">
          <Text size="sm" weight="medium" numberOfLines={1} className="flex-1">
            {s.title}
          </Text>
          <Text size="xs" color="mutedForeground" tabular>
            {sentAtLabel(s.created_at)}
          </Text>
        </View>
        <Text size="xs" color={tone === 'failed' ? 'destructive' : 'mutedForeground'} tabular>
          {`${sendSummary(s.counts)} · ${creditsLine(s.counts.texts)}`}
        </Text>
      </View>
    </Pressable>
  );
}

function SendDetail({ id }: { id: number }) {
  const { sms } = useApi();
  const { resolution } = useTenant();
  const toast = useToast();
  const invalidate = useInvalidate();
  const [confirm, setConfirm] = useState(false);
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
  return (
    <View className="gap-4" testID="sms-send-detail">
      <View className="gap-0.5">
        <Text size="lg" weight="semibold">
          {s.title}
        </Text>
        <Text size="xs" color="mutedForeground">
          {`${sentAtLabel(s.created_at)} · ${sentByLine(s.sent_by_name, s.sent_by_role)}`}
        </Text>
      </View>
      <View className="flex-row flex-wrap gap-3">
        <Kpi label="Sent" value={s.counts.sent.toLocaleString()} />
        <Kpi label="Failed" value={s.counts.failed.toLocaleString()} />
        <Kpi label="Waiting" value={s.counts.pending.toLocaleString()} />
        <Kpi label="Credits" value={s.counts.texts.toLocaleString()} />
      </View>
      {s.message ? (
        <View className="bg-muted/50 rounded-lg p-3">
          <Text size="sm">{s.message}</Text>
        </View>
      ) : null}
      {failed.length ? (
        <Button
          icon={RotateCw}
          label={retry.isPending ? 'Sending…' : `Retry ${plural(failed.length, 'failed text')}`}
          disabled={retry.isPending}
          onPress={() => setConfirm(true)}
          testID="sms-send-retry"
        />
      ) : null}
      <View className="border-border overflow-hidden rounded-lg border">
        {[...failed, ...rest].map((l) => (
          <View
            key={l.id}
            className="border-border flex-row items-start gap-3 border-b px-3 py-2.5"
          >
            <View className="min-w-0 flex-1">
              <Text size="sm" weight="medium" numberOfLines={1}>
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
                <Text size="xs" color="destructive" numberOfLines={2}>
                  {l.error_reason}
                </Text>
              ) : null}
            </View>
            <StatusBadge status={STATUS_BADGE[l.status]} label={STATUS_LABELS[l.status]} />
          </View>
        ))}
        {s.logs.length === 0 ? (
          <View className="p-3">
            <Text size="sm" color="mutedForeground">
              No texts in this send.
            </Text>
          </View>
        ) : null}
      </View>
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
  category,
  setCategory,
  status,
  setStatus,
}: {
  category: CategoryFilter;
  setCategory: (c: CategoryFilter) => void;
  status: 'all' | 'failed';
  setStatus: (s: 'all' | 'failed') => void;
}) {
  const { sms } = useApi();
  const { resolution } = useTenant();
  const split = useMinWidth('lg');
  const [date, setDate] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);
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

  const filters = (
    <View className="gap-3">
      <View className="flex-row flex-wrap gap-2" role="group" aria-label="Kind">
        {(Object.keys(SEND_CATEGORY_LABELS) as CategoryFilter[]).map((c) => (
          <FilterChip
            key={c}
            label={SEND_CATEGORY_LABELS[c]}
            on={category === c}
            onPress={() => setCategory(c)}
            testID={`sms-filter-${c}`}
          />
        ))}
      </View>
      <View className="flex-row flex-wrap items-center gap-3">
        <Segmented<'all' | 'failed'>
          label="Status"
          options={[
            { value: 'all', label: 'All' },
            { value: 'failed', label: 'Has failed' },
          ]}
          value={status}
          onChange={setStatus}
          testID="sms-status"
        />
        <View className="w-44">
          <DateInput label="Day" value={date} onChange={setDate} />
        </View>
        {date ? (
          <Button variant="link" size="sm" label="Any day" onPress={() => setDate('')} />
        ) : null}
      </View>
    </View>
  );

  const list = q.isPending ? (
    <View className="gap-2">
      <Skeleton height={56} />
      <Skeleton height={56} />
      <Skeleton height={56} />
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
  ) : (
    <View className="border-border overflow-hidden rounded-xl border" testID="sms-sends">
      {items.map((s) => (
        <SendRow key={s.id} s={s} on={current === s.id} onPress={() => setOpenId(s.id)} />
      ))}
    </View>
  );

  return (
    <View className="gap-4">
      {filters}
      {split ? (
        <View className="flex-row items-start gap-4">
          <View className="w-[380px] gap-3">
            {list}
            <Pagination page={page} totalPages={totalPages} onPage={setPage} busy={q.isFetching} />
          </View>
          <View className="min-w-0 flex-1">
            {current ? (
              <SectionCard>
                <SendDetail key={current} id={current} />
              </SectionCard>
            ) : null}
          </View>
        </View>
      ) : (
        <>
          {list}
          <Pagination page={page} totalPages={totalPages} onPage={setPage} busy={q.isFetching} />
          <Dialog
            open={openId !== null}
            onClose={() => setOpenId(null)}
            title="Sent texts"
            testID="sms-send-sheet"
          >
            {openId !== null ? <SendDetail key={openId} id={openId} /> : null}
          </Dialog>
        </>
      )}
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
        <Text size="sm" weight="medium">
          Classes
        </Text>
        <View className="flex-row flex-wrap gap-2" role="group" aria-label="Classes">
          {schoolClasses.map((c) => (
            <FilterChip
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
      <View className="gap-1">
        <Textarea
          label="Message"
          placeholder="Type your message…"
          rows={6}
          value={text}
          onChange={setText}
          testID="bulk-message"
        />
        <Estimate text={text} suffix=" per guardian" />
      </View>
      {sorted.length > 0 ? (
        countQ.isPending && !count ? (
          <Skeleton height={80} />
        ) : count ? (
          <View className="border-border gap-1.5 rounded-lg border p-3" testID="bulk-cost">
            {count.classBreakdown.map((b) => (
              <View key={b.cls} className="flex-row justify-between">
                <Text size="sm" color="mutedForeground">
                  {label(b.cls)}
                </Text>
                <Text size="sm" tabular>
                  {b.withPhone} of {b.total} have a number
                </Text>
              </View>
            ))}
            <View className="border-border mt-1 flex-row justify-between border-t pt-2">
              <Text size="sm" weight="medium">
                Credits needed
              </Text>
              <Text
                size="sm"
                weight="semibold"
                tabular
                color={cost.tooExpensive ? 'destructive' : undefined}
              >
                {text ? cost.credits.toLocaleString() : '—'}
              </Text>
            </View>
            <View className="flex-row justify-between">
              <Text size="sm" color="mutedForeground">
                Left after sending
              </Text>
              <Text size="sm" tabular color={cost.tooExpensive ? 'destructive' : 'mutedForeground'}>
                {balance != null && text ? (balance - cost.credits).toLocaleString() : '—'}
              </Text>
            </View>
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
  const toast = useToast();
  const invalidate = useInvalidate();
  const [raw, setRaw] = useState('1000');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const parsed = topupAmount(raw);

  const request = useMutation({
    mutationFn: (amount: number) => sms.requestTopup(amount, note),
    onSuccess: (r) => {
      toast.success(`Asked for ${r.amount.toLocaleString()} more texts`);
      setNote('');
      setTouched(false);
      invalidate('sms-topups');
      onClose();
    },
    onError: (e) => toast.error(mutationErrorMessage(e, "Couldn't send the request")),
  });
  const submit = () => {
    setTouched(true);
    if (parsed.amount != null) request.mutate(parsed.amount);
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
            label={request.isPending ? 'Sending…' : 'Send request'}
            disabled={request.isPending}
            onPress={submit}
            testID="sms-topup-submit"
          />
        </View>
      }
    >
      <View className="flex-row flex-wrap gap-2">
        {TOPUP_PRESETS.map((n) => (
          <FilterChip
            key={n}
            label={n.toLocaleString()}
            on={parsed.amount === n}
            onPress={() => setRaw(String(n))}
            testID={`sms-topup-${n}`}
          />
        ))}
      </View>
      <View className="gap-1">
        <Input
          accessibilityLabel="Number of texts"
          keyboardType="number-pad"
          value={raw}
          onChangeText={setRaw}
          testID="sms-topup-amount"
        />
        {touched && parsed.error ? (
          <Text size="xs" color="destructive">
            {parsed.error}
          </Text>
        ) : (
          <Text size="xs" color="mutedForeground">
            {priceLine(parsed.amount)}
          </Text>
        )}
      </View>
      <Textarea
        label="Note for the platform (optional)"
        rows={3}
        value={note}
        onChange={setNote}
        placeholder="Note (optional)"
      />
    </Dialog>
  );
}

// ─── Automatic texts ─────────────────────────────────────────────────────────

function AutomaticTab({
  draft,
  setDraft,
  required,
  setRequired,
  errors,
  setErrors,
  schoolName,
}: {
  draft: SmsSettings;
  setDraft: (patch: Partial<SmsSettings>) => void;
  required: string[];
  setRequired: (r: string[]) => void;
  errors: Partial<Record<AnyTemplateField, string>>;
  setErrors: (e: Partial<Record<AnyTemplateField, string>>) => void;
  schoolName: string;
}) {
  const { sms } = useApi();
  const toast = useToast();
  const invalidate = useInvalidate();
  const wide = useBreakpoint() === 'desktop';
  const [preview, setPreview] = useState<AnyTemplateField | null>(null);
  const [phone, setPhone] = useState('');
  const [testText, setTestText] = useState('');
  const [testErrors, setTestErrors] = useState<{ phoneNumber?: string; message?: string }>({});
  const lang = draft.language;
  const sample = { ...SAMPLE_SMS_VALUES, school_name: schoolName };
  const otherNote = otherLanguageNote(errors, lang);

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
    const v = testSmsErrors(phone, testText, PHONE_NUMBER);
    setTestErrors(v.errors);
    if (Object.keys(v.errors).length === 0) test.mutate({ phone: v.phone, message: v.message });
  };

  return (
    <View className="gap-4">
      <SectionCard>
        <View className="gap-4">
          <Checkbox
            checked={draft.is_active}
            onChange={(on) => {
              setDraft({ is_active: on });
              if (!on) setErrors({});
            }}
            label="Send automatic attendance texts"
            description="When off, guardians get no texts from attendance, whatever the settings below say."
            testID="sms-master"
          />
          <View className="gap-1.5">
            <Text size="sm" weight="medium">
              Text language
            </Text>
            <Segmented<SmsLanguage>
              label="Text language"
              options={[
                { value: 'bn', label: LANGUAGE_LABELS.bn },
                { value: 'en', label: LANGUAGE_LABELS.en },
              ]}
              value={lang}
              onChange={(l) => {
                setDraft({ language: l });
                setPreview(null);
              }}
              testID="sms-language"
            />
            <Text size="xs" color="mutedForeground">
              Bangla texts use more credits: one credit holds 70 Bangla letters, or 160 English
              ones.
            </Text>
          </View>
        </View>
      </SectionCard>
      {otherNote ? (
        <Banner tone="warning" title="Check the other language" message={otherNote} />
      ) : null}
      <View className={cn('gap-4', wide && 'flex-row items-start')}>
        <View className={cn('gap-4', wide && 'min-w-0 flex-[3]')}>
          <Text size="sm" weight="semibold">
            Text guardians get
          </Text>
          {TEMPLATES.map((t) => {
            const field = langField(t.field, lang);
            const text = draft[field];
            const filled = fillSmsTemplate(text, sample);
            const err = errors[field];
            return (
              <SectionCard key={field} testID={`template-${field}`}>
                <View className="gap-3">
                  <View className="flex-row items-start justify-between gap-3">
                    <View className="min-w-0 flex-1">
                      <View className="flex-row items-center gap-2">
                        <View className={cn('h-2 w-2 rounded-full', t.dot)} />
                        <Text size="sm" weight="semibold">
                          {t.title}
                        </Text>
                      </View>
                      <Text size="xs" color="mutedForeground">
                        {t.description}
                      </Text>
                    </View>
                    <Checkbox
                      checked={draft[t.toggle]}
                      onChange={(on) => {
                        setDraft({ [t.toggle]: on });
                        if (!on) {
                          setErrors({
                            ...errors,
                            [t.field]: undefined,
                            [langField(t.field, 'bn')]: undefined,
                          });
                        }
                      }}
                      label="Send"
                    />
                  </View>
                  <Textarea
                    label={`${t.title} text, ${LANGUAGE_LABELS[lang]}`}
                    rows={5}
                    value={text}
                    disabled={!draft[t.toggle]}
                    onChange={(v) => {
                      setDraft({ [field]: v });
                      if (err) {
                        setErrors({
                          ...errors,
                          [field]: templateError(t, { ...draft, [field]: v }, required, lang),
                        });
                      }
                    }}
                    testID={`template-input-${field}`}
                  />
                  {err ? (
                    <Text size="xs" color="destructive">
                      {err}
                    </Text>
                  ) : null}
                  <View className="flex-row flex-wrap items-center justify-between gap-2">
                    <Estimate text={filled} suffix=" per student" />
                    {text ? (
                      <Button
                        variant="link"
                        size="sm"
                        label={preview === field ? 'Hide preview' : 'Preview with a sample student'}
                        onPress={() => setPreview(preview === field ? null : field)}
                      />
                    ) : null}
                  </View>
                  {preview === field && text ? (
                    <View className="bg-muted/50 rounded-lg p-3">
                      <Text size="sm">{filled}</Text>
                    </View>
                  ) : null}
                </View>
              </SectionCard>
            );
          })}
        </View>
        <View className={cn('gap-4', wide && 'min-w-[260px] flex-[2]')}>
          <SectionCard title="Placeholders">
            <View className="gap-3">
              <Text size="sm" color="mutedForeground">
                Ticked placeholders must be in every text, in both languages. Unticked ones
                aren&apos;t allowed. {'{student_name}'} is always needed.
              </Text>
              {ELECTIVE_TOKENS.map((tok) => {
                const on = required.includes(tok.id);
                return (
                  <Checkbox
                    key={tok.id}
                    boxed
                    checked={on}
                    onChange={(next) =>
                      setRequired(
                        next ? [...required, tok.id] : required.filter((p) => p !== tok.id),
                      )
                    }
                    label={`${tok.label}  ${tok.id}`}
                  />
                );
              })}
            </View>
          </SectionCard>
          <SectionCard
            title="Send a test text"
            description="Goes to one phone and uses real credits."
          >
            <View className="gap-3">
              <View className="gap-1">
                <Input
                  accessibilityLabel="Phone number"
                  keyboardType="phone-pad"
                  placeholder="017XXXXXXXX"
                  value={phone}
                  onChangeText={(v) => {
                    setPhone(v);
                    if (testErrors.phoneNumber) {
                      setTestErrors({ ...testErrors, phoneNumber: undefined });
                    }
                  }}
                  testID="test-phone"
                />
                {testErrors.phoneNumber ? (
                  <Text size="xs" color="destructive">
                    {testErrors.phoneNumber}
                  </Text>
                ) : null}
              </View>
              <View className="gap-1">
                <Textarea
                  label="Test message"
                  rows={3}
                  placeholder="Hello from school"
                  value={testText}
                  onChange={(v) => {
                    setTestText(v);
                    if (testErrors.message) setTestErrors({ ...testErrors, message: undefined });
                  }}
                  testID="test-message"
                />
                {testErrors.message ? (
                  <Text size="xs" color="destructive">
                    {testErrors.message}
                  </Text>
                ) : (
                  <Estimate text={testText} />
                )}
              </View>
              <Button
                variant="link"
                size="sm"
                label="Use the Absent text with a sample student"
                onPress={() =>
                  setTestText(fillSmsTemplate(draft[langField('absent_template', lang)], sample))
                }
                testID="test-use-absent"
              />
              <Button
                variant="outline"
                icon={Send}
                label={test.isPending ? 'Sending…' : 'Send test text'}
                disabled={test.isPending}
                onPress={sendTest}
                testID="test-send"
              />
            </View>
          </SectionCard>
        </View>
      </View>
    </View>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export function SmsScreen() {
  const { sms, attendance } = useApi();
  const { resolution } = useTenant();
  const queryClient = useQueryClient();
  const toast = useToast();
  const invalidate = useInvalidate();
  const wide = useBreakpoint() === 'desktop';
  const [tab, setTab] = useState<Tab>('overview');
  const [sentCategory, setSentCategory] = useState<CategoryFilter>('all');
  const [sentStatus, setSentStatus] = useState<'all' | 'failed'>('all');
  const [composeOpen, setComposeOpen] = useState(false);
  const [topupOpen, setTopupOpen] = useState(false);

  const balanceKey = privateQueryKey(resolution.tenantKey, 'sms-balance');
  const balanceQ = useQuery({
    queryKey: balanceKey,
    queryFn: ({ signal }) => sms.balance(signal),
    staleTime: 60_000,
  });
  const balance = balanceQ.data?.estimatedSms ?? null;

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
  const [required, setRequiredState] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<AnyTemplateField, string>>>({});
  useEffect(() => {
    if (settingsQ.data && !dirty) {
      setDraftState(settingsQ.data);
      setRequiredState(initialRequired(settingsQ.data));
      setErrors({});
    }
  }, [settingsQ.data, dirty]);
  const setDraft = (patch: Partial<SmsSettings>) => {
    setDirty(true);
    setDraftState((prev) => (prev ? { ...prev, ...patch } : prev));
  };
  const setRequired = (r: string[]) => {
    setDirty(true);
    setRequiredState(r);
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

  return (
    <PageLayout
      title="SMS"
      description={
        balanceQ.isPending
          ? 'Loading balance…'
          : balanceQ.isError
            ? 'Balance unavailable'
            : `${balance != null ? balance.toLocaleString() : '—'} texts left`
      }
      actions={
        <View className="flex-row gap-2">
          {wide ? (
            <Button
              size="sm"
              icon={Send}
              label="Send a text"
              onPress={() => setComposeOpen(true)}
            />
          ) : null}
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
        </View>
      }
      footer={footer}
    >
      <Tabs
        tabs={[
          { id: 'overview', label: 'Overview', icon: BarChart3 },
          { id: 'sent', label: 'Sent', icon: Inbox },
          { id: 'automatic', label: 'Automatic texts', icon: Settings },
        ]}
        value={tab}
        onChange={setTab}
        testID="sms-tab"
      />
      {tab === 'overview' ? (
        <OverviewTab
          balance={balance}
          balanceLoading={balanceQ.isPending}
          selfHosted={balanceQ.data?.selfHosted ?? false}
          settings={settingsQ.data}
          onTurnOn={() => {
            if (draft && !draft.is_active) setDraft({ is_active: true });
            setTab('automatic');
          }}
          onRequest={() => setTopupOpen(true)}
          onCompose={() => setComposeOpen(true)}
          onFailed={() => {
            setSentCategory('all');
            setSentStatus('failed');
            setTab('sent');
          }}
        />
      ) : tab === 'sent' ? (
        <SentTab
          category={sentCategory}
          setCategory={setSentCategory}
          status={sentStatus}
          setStatus={setSentStatus}
        />
      ) : draft ? (
        <AutomaticTab
          draft={draft}
          setDraft={setDraft}
          required={required}
          setRequired={setRequired}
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
      <ComposeDialog
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        balance={balance}
        selfHosted={balanceQ.data?.selfHosted ?? false}
        onSent={() => {
          setComposeOpen(false);
          setSentCategory('bulk');
          setSentStatus('all');
          setTab('sent');
        }}
      />
      <TopupDialog open={topupOpen} onClose={() => setTopupOpen(false)} />
    </PageLayout>
  );
}
