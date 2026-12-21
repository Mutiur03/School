/**
 * Fees overview (mockup "Accounts and fees redesign", Overview): what came in today, this month
 * and this year, the last seven days as bars, and the latest receipts (a row opens the receipt).
 * Until the first receipt it shows the set-up steps in the order they depend on each other:
 * cash/bank accounts, fees, an amount per class, waivers (optional), the first collection.
 * Live data: GET /api/fee-reports/summary?date, and only while setting up GET /api/acc-heads,
 * /api/fee-heads, /api/fee-structures?year and /api/fee-waivers?year.
 */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  Banknote,
  Check,
  ChevronRight,
  RefreshCw,
  TriangleAlert,
  Wallet,
} from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import {
  Amount,
  FinancePage,
  ListRow,
  TableHead,
  TableRow,
  TwoLine,
  type Col,
} from '@/features/finance/kit';
import { useAccHeads, useFeeHeads, useFinanceKey } from '@/features/finance/queries';
import { formatDay, todayYmd } from '@/features/holidays/model';
import { Cap, Card, DOT, Dot, Pill, Stat, StateMessage } from '@/features/platform/kit';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { FeeSummary } from '@/lib/api';
import { formatTaka, ZERO, type Paisa } from '@/lib/money/money';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import {
  barDay,
  barHeights,
  monthName,
  setupProgress,
  SETUP_STEPS,
  shortMoney,
  type SetupStep,
} from './model';
import { ReceiptDialog } from './ReceiptDialog';

const VIOLET = '#7c3aed';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const COLS: readonly Col[] = [
  { label: 'Receipt', w: 12 },
  { label: 'Student', w: 34 },
  { label: 'Class', w: 24 },
  { label: 'Date', w: 14 },
  { label: 'Amount', w: 16, right: true },
];

export function FeeOverviewScreen() {
  const { fees } = useApi();
  const { label } = useSchoolClasses();
  const key = useFinanceKey();
  const router = useRouter();
  const phone = useBreakpoint() === 'mobile';
  const [today] = useState(todayYmd());
  const [openId, setOpenId] = useState<number | null>(null);
  const q = useQuery({
    queryKey: key('fee-summary', today),
    queryFn: () => fees.summary(today),
    staleTime: 30_000,
  });
  const d = q.data;
  const firstUse = !!d && d.latest.length === 0 && d.year === 0;
  const now = new Date();
  const day = now.getDate();
  const month = monthName(now.getMonth() + 1);

  const collect = (
    <Button
      icon={Banknote}
      size={phone ? 'lg' : 'default'}
      label="Collect fees"
      href="/fees/collect"
      onPress={() => router.push('/fees/collect')}
      testID="go-collect"
    />
  );
  const stats = [
    {
      label: 'Today',
      value: d?.today,
      sub: `${DAYS[now.getDay()]} ${day} ${month}`,
      dot: DOT.green,
    },
    {
      label: 'This month',
      value: d?.month,
      sub: day === 1 ? `1 ${month}` : `1 to ${day} ${month}`,
      dot: DOT.blue,
    },
    { label: 'This year', value: d?.year, sub: 'Since 1 January', dot: VIOLET },
  ];

  return (
    <FinancePage
      title="Fees"
      description={
        q.isPending
          ? 'Loading…'
          : `Money collected from students. ${DAYS[now.getDay()]!.slice(0, 3)} ${formatDay(today)}`
      }
      actions={firstUse ? undefined : collect}
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      {q.isError && !d ? (
        <Card>
          <StateMessage
            icon={TriangleAlert}
            tone="red"
            title="Couldn't load fees"
            text={`${q.error.message} Nothing was changed.`}
            action={<Button icon={RefreshCw} label="Try again" onPress={() => void q.refetch()} />}
          />
        </Card>
      ) : firstUse ? (
        <>
          <SetupCard year={now.getFullYear()} phone={phone} />
          {phone ? null : (
            <Card>
              <StateMessage
                icon={Wallet}
                title="No fees collected yet"
                text="Totals, the last 7 days and the latest receipts show here after the first receipt."
              />
            </Card>
          )}
        </>
      ) : (
        <>
          {phone ? (
            <>
              {collect}
              <View className="gap-2">
                <SmallStat {...stats[0]!} loading={q.isPending} />
                <View className="flex-row gap-2">
                  <SmallStat {...stats[1]!} loading={q.isPending} grow />
                  <SmallStat {...stats[2]!} loading={q.isPending} grow />
                </View>
              </View>
            </>
          ) : (
            <View className="flex-row gap-4">
              {stats.map((s) => (
                <Stat
                  key={s.label}
                  label={s.label}
                  value={formatTaka(s.value ?? ZERO)}
                  sub={s.sub}
                  dot={s.dot}
                  loading={q.isPending}
                />
              ))}
            </View>
          )}
          <Card
            title="Last 7 days"
            sub={phone ? undefined : 'Collected each day, in taka'}
            testID="fee-7days"
          >
            <Bars days={d?.last_7_days ?? []} today={today} height={phone ? 90 : 130} />
          </Card>
          <Latest
            rows={d?.latest ?? []}
            loading={q.isPending}
            phone={phone}
            label={label}
            onOpen={setOpenId}
            onAll={() => router.push('/fees/receipts')}
          />
        </>
      )}
      <ReceiptDialog id={openId} onClose={() => setOpenId(null)} />
    </FinancePage>
  );
}

function SmallStat({
  label,
  value,
  dot,
  loading,
  grow,
}: {
  label: string;
  value: Paisa | undefined;
  dot: string;
  loading: boolean;
  grow?: boolean;
}) {
  return (
    <View
      style={grow ? { flex: 1 } : undefined}
      className="gap-0.5 rounded-[12px] border border-slate-200 bg-white px-3.5 py-3"
    >
      <View className="flex-row items-center gap-1.5">
        <Dot color={dot} />
        <Text className="text-[13px] leading-[18px] text-slate-500">{label}</Text>
      </View>
      {loading ? (
        <View className="my-1 h-[18px] w-24 rounded-md bg-slate-200" />
      ) : (
        <Text weight="bold" tabular numberOfLines={1} className="text-[18px] leading-[26px]">
          {formatTaka(value ?? ZERO)}
        </Text>
      )}
    </View>
  );
}

function Bars({
  days,
  today,
  height,
}: {
  days: FeeSummary['last_7_days'];
  today: string;
  height: number;
}) {
  const heights = barHeights(days);
  return (
    <View
      className="flex-row items-end gap-2 sm:gap-3"
      style={{ minHeight: height + 44 }}
      accessibilityLabel={`Collected in the last 7 days: ${days
        .map((x) => `${barDay(x.date, today)} ${shortMoney(x.total)}`)
        .join(', ')}`}
    >
      {days.map((x, i) => (
        <View key={x.date} style={{ flex: 1 }} className="min-w-0 gap-1.5">
          <Text
            weight="semibold"
            tabular
            numberOfLines={1}
            className="text-center text-[11px] leading-4 text-slate-700 sm:text-[12px]"
          >
            {x.total ? shortMoney(x.total) : ' '}
          </Text>
          <View
            className={cn(
              'rounded-t-[4px]',
              !x.total ? 'bg-slate-200' : x.date === today ? 'bg-slate-900' : 'bg-slate-500',
            )}
            style={{ height: x.total ? Math.max(3, (height * (heights[i] ?? 0)) / 100) : 3 }}
          />
          <Text numberOfLines={1} className="text-center text-[12px] leading-4 text-slate-500">
            {barDay(x.date, today)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Latest({
  rows,
  loading,
  phone,
  label,
  onOpen,
  onAll,
}: {
  rows: FeeSummary['latest'];
  loading: boolean;
  phone: boolean;
  label: (cls: number, section?: string | null) => string;
  onOpen: (id: number) => void;
  onAll: () => void;
}) {
  const skeleton = [0, 1, 2, 3].map((i) => (
    <View
      key={i}
      className={cn('h-[52px] justify-center px-5', i > 0 && 'border-t border-slate-100')}
    >
      <Skeleton height={16} />
    </View>
  ));
  const all = (
    <Button
      variant="ghost"
      size="sm"
      label="All receipts"
      onPress={onAll}
      className="-mr-2 px-2"
      testID="fee-all-receipts"
    />
  );
  const none = (
    <Text className="px-5 py-6 text-[14px] text-slate-500">No receipts this year yet.</Text>
  );
  if (phone) {
    return (
      <View className="gap-3" testID="fee-latest">
        <View className="flex-row items-center px-1">
          <Cap className="flex-1">Latest receipts</Cap>
          {all}
        </View>
        <Card flush>
          {loading
            ? skeleton
            : rows.length === 0
              ? none
              : rows.map((r, i) => (
                  <ListRow
                    key={r.id}
                    first={i === 0}
                    title={r.student_name}
                    sub={`#${r.receipt_no} · ${label(r.class, r.section)} · Roll ${r.roll}`}
                    right={<Amount value={r.total} strong className="text-[15px]" />}
                    onPress={() => onOpen(r.id)}
                  />
                ))}
        </Card>
      </View>
    );
  }
  return (
    <Card
      flush
      title="Latest receipts"
      sub="Tap a receipt to open it"
      right={all}
      testID="fee-latest"
    >
      {loading ? (
        skeleton
      ) : rows.length === 0 ? (
        none
      ) : (
        <>
          <TableHead cols={COLS} />
          {rows.map((r) => (
            <TableRow
              key={r.id}
              testID="fee-latest-row"
              cols={COLS}
              height={52}
              onPress={() => onOpen(r.id)}
              cells={[
                <Text key="n" weight="semibold" tabular className="text-[14px]">
                  {`#${r.receipt_no}`}
                </Text>,
                <TwoLine key="s" title={r.student_name} />,
                `${label(r.class, r.section)} · ${r.roll}`,
                formatDay(r.date).split(' ').slice(0, 2).join(' '),
                <Amount key="a" value={r.total} strong />,
              ]}
            />
          ))}
        </>
      )}
    </Card>
  );
}

const names = (list: readonly { name: string }[]) =>
  `${list.length} added: ${list
    .slice(0, 3)
    .map((x) => x.name)
    .join(', ')}${list.length > 3 ? '…' : ''}`;

function SetupCard({ year, phone }: { year: number; phone: boolean }) {
  const { fees } = useApi();
  const key = useFinanceKey();
  const router = useRouter();
  const { classes } = useSchoolClasses();
  const acc = useAccHeads();
  const heads = useFeeHeads();
  const structure = useQuery({
    queryKey: key('fee-structure', year),
    queryFn: () => fees.structures(year),
  });
  const waivers = useQuery({
    queryKey: key('fee-waivers', year),
    queryFn: () => fees.waivers({ year }),
  });
  const cash = (acc.data ?? []).filter((h) => h.is_cash_bank && h.is_active);
  const active = (heads.data ?? []).filter((h) => h.is_active);
  const set = new Set((structure.data ?? []).map((r) => r.class));
  const { done, next } = setupProgress({
    accounts: cash.length > 0,
    heads: active.length > 0,
    structure: set.size > 0,
    waivers: (waivers.data ?? []).length > 0,
    collect: false,
  });
  const loading = acc.isPending || heads.isPending || structure.isPending || waivers.isPending;
  const steps: Record<
    SetupStep,
    { title: string; text: string; done: string | null; action: string; go: () => void }
  > = {
    accounts: {
      title: 'Add your cash and bank accounts',
      text: 'Where fee money goes, like Cash in hand and Sonali Bank.',
      done: cash.length ? names(cash) : null,
      action: 'Add accounts',
      go: () => router.push('/accounts/heads'),
    },
    heads: {
      title: 'Add the fees you charge',
      text: 'Tuition, exam, session and so on.',
      done: active.length ? names(active) : null,
      action: 'Add fees',
      go: () => router.push('/fees/heads'),
    },
    structure: {
      title: 'Set the amount for each class',
      text: `What a student in each class pays in ${year}.`,
      done: set.size ? `${set.size} of ${Math.max(classes.length, set.size)} classes set` : null,
      action: 'Set amounts',
      go: () => router.push('/fees/structure'),
    },
    waivers: {
      title: 'Add waivers',
      text: 'Students who pay less. Skip this if you have none.',
      done: waivers.data?.length ? `${waivers.data.length} added` : null,
      action: 'Add waivers',
      go: () => router.push('/fees/waivers'),
    },
    collect: {
      title: 'Collect the first fee',
      text: 'Pick a student, tick what they pay, print the receipt.',
      done: null,
      action: 'Collect',
      go: () => router.push('/fees/collect'),
    },
  };
  return (
    <Card
      flush
      title="Set up fees in this order"
      sub={
        loading
          ? 'Checking what is ready…'
          : done
            ? `${done} of 5 done`
            : '5 steps. Each one needs the one before it.'
      }
      testID="fee-setup"
    >
      {SETUP_STEPS.map((id, i) => {
        const s = steps[id];
        const isDone = !loading && s.done !== null;
        const current = !loading && next === id;
        return (
          <View
            key={id}
            testID={`fee-setup-${id}`}
            className={cn(
              'min-h-[72px] flex-row items-center gap-4',
              phone ? 'px-4 py-3' : 'px-5 py-3.5',
              i > 0 && 'border-t border-slate-100',
            )}
          >
            <View
              className={cn(
                'h-8 w-8 items-center justify-center rounded-full border',
                isDone
                  ? 'border-green-100 bg-green-100'
                  : current
                    ? 'border-slate-900 bg-slate-900'
                    : 'border-slate-300 bg-white',
              )}
            >
              {isDone ? (
                <Icon icon={Check} size={16} rawColor="#166534" />
              ) : (
                <Text
                  weight="bold"
                  className={cn('text-[14px]', current ? 'text-white' : 'text-slate-500')}
                >
                  {i + 1}
                </Text>
              )}
            </View>
            <View className="min-w-0 flex-1">
              <View className="flex-row items-center gap-2">
                <Text weight="semibold" className="shrink text-[15px] leading-[22px]">
                  {s.title}
                </Text>
                {id === 'waivers' && !phone ? <Pill label="Optional" tone="grey" /> : null}
              </View>
              <Text className="text-[13px] leading-[18px] text-slate-500">
                {isDone ? s.done : s.text}
              </Text>
            </View>
            {isDone ? (
              <Button variant="ghost" size="sm" label="Change" onPress={s.go} />
            ) : current ? (
              <Button
                label={phone ? 'Start' : s.action}
                onPress={s.go}
                className={phone ? undefined : 'w-[136px] px-0'}
              />
            ) : phone ? (
              <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
            ) : (
              <Button
                variant="outline"
                label={s.action}
                onPress={s.go}
                className="w-[136px] px-0"
              />
            )}
          </View>
        );
      })}
    </Card>
  );
}
