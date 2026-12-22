/**
 * Fiscal Years (mockup "Accounts and fees redesign", Fiscal years): what came in, went out and was
 * left over each year, with Close year or Reopen. Closing the running year warns first and offers
 * "Keep it open". Where the server's order rule blocks a button, it says which year goes first.
 * Live data: GET /api/acc-years, PUT /api/acc-years/:year, DELETE /api/acc-years/:year.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { CalendarDays, Lock, LockOpen, TriangleAlert } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { reopenYearMessage, yearHold, yearRunning } from '@/features/accounts/model';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import {
  Amount,
  DangerButton,
  FinanceDialog,
  FinancePage,
  FormFooter,
  Note,
  TableFoot,
  TableHead,
  TableRow,
  type Col,
} from '@/features/finance/kit';
import { MONEY_KEYS, useAccYears } from '@/features/finance/queries';
import { todayYmd } from '@/features/holidays/model';
import { Card, Pill, StateMessage } from '@/features/platform/kit';
import { formatDate } from '@/features/student/format';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { AccYear } from '@/lib/api';
import { ZERO } from '@/lib/money/money';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

const COLS: readonly Col[] = [
  { label: 'Year', w: 12 },
  { label: 'Income', w: 18, right: true },
  { label: 'Expense', w: 18, right: true },
  { label: 'Left over', w: 18, right: true },
  { label: 'Status', w: 18 },
  { label: '', w: 16, right: true },
];
const CLOSE_COLS: readonly Col[] = [
  { label: '', w: 60 },
  { label: '', w: 40, right: true },
];

export function FiscalYearsScreen() {
  const { accounts } = useApi();
  const phone = useBreakpoint() === 'mobile';
  const flight = useSingleFlight();
  const q = useAccYears();
  const years = q.data ?? [];
  const [closing, setClosing] = useState<AccYear | null>(null);
  const [reopening, setReopening] = useState<AccYear | null>(null);
  const close = useAdminMutation({
    mutationFn: (y: number) => accounts.closeYear(y),
    invalidate: MONEY_KEYS,
    success: 'Year closed.',
    failure: 'Failed to close the year.',
    onSuccess: () => setClosing(null),
  });
  const reopen = useAdminMutation({
    mutationFn: (y: number) => accounts.reopenYear(y),
    invalidate: MONEY_KEYS,
    success: 'Year reopened.',
    failure: 'Failed to reopen the year.',
    onSuccess: () => setReopening(null),
  });
  const busy = close.isPending || reopen.isPending;
  const early = closing ? yearRunning(closing.year, todayYmd()) : false;
  const sendClose = () =>
    closing && void flight.run(() => close.mutateAsync(closing.year)).catch(() => {});

  const status = (y: AccYear) =>
    y.closed ? (
      <View className="h-6 flex-row items-center gap-1 self-start rounded-full bg-slate-100 px-2.5">
        <Icon icon={Lock} size={12} rawColor="#475569" />
        <Text weight="semibold" numberOfLines={1} className="text-[12px] leading-4 text-slate-600">
          {`Closed${y.closed_at && !phone ? ` ${formatDate(y.closed_at)}` : ''}`}
        </Text>
      </View>
    ) : (
      <Pill label="Open" tone="green" />
    );
  const action = (y: AccYear) => {
    const hold = yearHold(y, years, todayYmd());
    if (hold)
      return (
        <Text
          className={cn('text-[13px] leading-[18px] text-slate-500', phone && 'py-2 text-center')}
        >
          {hold}
        </Text>
      );
    return (
      <Button
        variant="outline"
        size={phone ? 'lg' : 'default'}
        icon={y.closed ? LockOpen : Lock}
        label={y.closed ? 'Reopen' : 'Close year'}
        disabled={busy}
        onPress={() => (y.closed ? setReopening(y) : setClosing(y))}
        testID={`${y.closed ? 'reopen' : 'close'}-${y.year}`}
      />
    );
  };

  return (
    <FinancePage
      title="Fiscal years"
      description="January to December. Close a year when nothing in it will change."
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      {q.isError && !q.data ? (
        <Card>
          <StateMessage
            icon={TriangleAlert}
            tone="red"
            title="Couldn't load the years"
            text={q.error.message}
            action={<Button label="Try again" onPress={() => void q.refetch()} />}
          />
        </Card>
      ) : q.isPending ? (
        <Card flush>
          {[0, 1].map((i) => (
            <View
              key={i}
              className={cn('h-[72px] justify-center px-5', i > 0 && 'border-t border-slate-100')}
            >
              <Skeleton height={18} />
            </View>
          ))}
        </Card>
      ) : years.length === 0 ? (
        <Card>
          <StateMessage
            icon={CalendarDays}
            title="No years yet"
            text="The first year shows here once something is recorded."
          />
        </Card>
      ) : phone ? (
        years.map((y) => (
          <Card key={y.year} flush testID={`year-${y.year}`}>
            <View className="flex-row items-center px-4 pb-2 pt-3.5">
              <Text weight="bold" tabular className="min-w-0 flex-1 text-[18px] leading-6">
                {String(y.year)}
              </Text>
              {status(y)}
            </View>
            {[
              { label: 'Income', value: y.income },
              { label: 'Expense', value: y.expense },
              { label: 'Left over', value: y.net, strong: true },
            ].map((l) => (
              <View key={l.label} className="h-8 flex-row items-center px-4">
                <Text
                  weight={l.strong ? 'bold' : 'regular'}
                  className="min-w-0 flex-1 text-[14px] text-slate-700"
                >
                  {l.label}
                </Text>
                <Amount value={l.value} strong={l.strong} />
              </View>
            ))}
            <View className="p-4">{action(y)}</View>
          </Card>
        ))
      ) : (
        <Card flush testID="acc-years">
          <TableHead cols={COLS} />
          {years.map((y) => (
            <TableRow
              key={y.year}
              cols={COLS}
              height={72}
              testID={`year-${y.year}`}
              cells={[
                <Text key="y" weight="bold" tabular className="text-[16px] leading-6">
                  {String(y.year)}
                </Text>,
                <Amount key="i" value={y.income} />,
                <Amount key="e" value={y.expense} />,
                <Amount key="n" value={y.net} strong />,
                status(y),
                action(y),
              ]}
            />
          ))}
        </Card>
      )}
      {years.length ? (
        <Note text="Closing moves what is left over into Retained Earnings and locks the year. You can reopen it later." />
      ) : null}

      <FinanceDialog
        open={closing !== null}
        onClose={() => setClosing(null)}
        busy={close.isPending}
        width={520}
        title={`Close ${closing?.year ?? ''}?`}
        testID="close-year"
        footer={
          early ? (
            <>
              <DangerButton
                label={close.isPending ? 'Closing…' : `Close ${closing?.year ?? ''} anyway`}
                onPress={() => sendClose()}
                disabled={close.isPending}
                testID="close-year-confirm"
              />
              <Button
                size={phone ? 'lg' : 'default'}
                label="Keep it open"
                onPress={() => setClosing(null)}
                disabled={close.isPending}
                testID="close-year-keep"
              />
            </>
          ) : (
            <FormFooter
              label={`Close ${closing?.year ?? ''}`}
              busy={close.isPending}
              onSubmit={() => sendClose()}
              onCancel={() => setClosing(null)}
              testID="close-year-confirm"
            />
          )
        }
      >
        {early ? (
          <Note
            tone="warn"
            title="The year isn't over"
            text={`${closing?.year} ends on 31 December. If you close it now, no more fees or vouchers can be added this year.`}
          />
        ) : (
          <Text className="text-[14px] leading-5 text-slate-700">
            {`No fee or voucher dated in ${closing?.year ?? ''} can be added or changed until you reopen it.`}
          </Text>
        )}
        <Card flush>
          <TableRow
            first
            cols={CLOSE_COLS}
            height={44}
            cells={['Income', <Amount key="i" value={closing?.income ?? ZERO} />]}
          />
          <TableRow
            cols={CLOSE_COLS}
            height={44}
            cells={['Expense', <Amount key="e" value={closing?.expense ?? ZERO} />]}
          />
          <TableFoot
            cols={CLOSE_COLS}
            cells={[
              (closing?.net ?? 0) < 0
                ? 'Comes out of Retained Earnings'
                : 'Goes to Retained Earnings',
              <Amount key="n" value={closing?.net ?? ZERO} strong />,
            ]}
          />
        </Card>
      </FinanceDialog>
      <FinanceDialog
        open={reopening !== null}
        onClose={() => setReopening(null)}
        busy={reopen.isPending}
        width={480}
        title={`Reopen ${reopening?.year ?? ''}?`}
        testID="reopen-year"
        footer={
          <FormFooter
            label={`Reopen ${reopening?.year ?? ''}`}
            busy={reopen.isPending}
            onSubmit={() =>
              reopening && void flight.run(() => reopen.mutateAsync(reopening.year)).catch(() => {})
            }
            onCancel={() => setReopening(null)}
            testID="reopen-year-confirm"
          />
        }
      >
        <Text className="text-[14px] leading-5 text-slate-700">
          {reopening ? reopenYearMessage(reopening) : ''}
        </Text>
      </FinanceDialog>
    </FinancePage>
  );
}
