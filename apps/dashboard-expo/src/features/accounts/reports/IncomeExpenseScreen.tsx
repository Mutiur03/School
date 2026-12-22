/**
 * Income vs Expense (mockup "Accounts and fees redesign", Reports): what came in, what went out
 * and what is left between two dates, then each account that made it up.
 * Live data: GET /api/acc-reports/income-expense?from&to.
 */
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { View } from 'react-native';
import { spanText } from '@/features/accounts/model';
import { incomeExpenseSheet } from '@/features/accounts/report-export';
import { AmountCard, ReportDates, ReportPage, useReportDates } from '@/features/accounts/report-ui';
import { ListLine } from '@/features/finance/kit';
import { useAccHeads, useFinanceKey } from '@/features/finance/queries';
import { Card, DOT, Stat } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { formatMoney, negPaisa } from '@/lib/money/money';
import { useApi } from '@/session/ApiProvider';

export function IncomeExpenseScreen() {
  const { accounts } = useApi();
  const key = useFinanceKey();
  const phone = useBreakpoint() === 'mobile';
  const heads = useAccHeads();
  const byId = useMemo(() => new Map((heads.data ?? []).map((h) => [h.id, h])), [heads.data]);
  const dates = useReportDates();
  const { from, to, params } = dates;
  const q = useQuery({
    queryKey: key('acc-report', 'income-expense', params),
    queryFn: () => accounts.incomeExpense(params),
  });
  const d = q.data;
  const span = spanText(from, to);
  const loss = !!d && d.net < 0;
  return (
    <ReportPage
      title="Income vs expense"
      description="What came in, what went out, and what is left."
      sheet={d ? () => incomeExpenseSheet(d, from, to) : null}
      filters={<ReportDates dates={dates} />}
      query={q}
      empty={!!d && !d.income.length && !d.expense.length}
    >
      {d ? (
        <>
          {phone ? (
            <Card flush testID="ie-net">
              <ListLine first label="Came in" value={d.total_income} />
              <ListLine label="Went out" value={d.total_expense} />
              <ListLine
                strong
                label={loss ? 'Short by' : 'Left over'}
                value={loss ? negPaisa(d.net) : d.net}
              />
            </Card>
          ) : (
            <View className="flex-row gap-4" testID="ie-net">
              <Stat
                label="Came in"
                value={`৳${formatMoney(d.total_income)}`}
                sub={span}
                dot={DOT.green}
              />
              <Stat
                label="Went out"
                value={`৳${formatMoney(d.total_expense)}`}
                sub={span}
                dot={DOT.amber}
              />
              <Stat
                label={loss ? 'Short by' : 'Left over'}
                value={`৳${formatMoney(loss ? negPaisa(d.net) : d.net)}`}
                sub={loss ? 'More went out than came in' : 'More came in than went out'}
              />
            </View>
          )}
          <View className={phone ? 'gap-4' : 'flex-row items-start gap-6'}>
            <AmountCard
              title="Income"
              rows={d.income}
              total={d.total_income}
              totalLabel="Total income"
              byId={byId}
              className="min-w-0 flex-1"
              testID="ie-income"
            />
            <AmountCard
              title="Expense"
              rows={d.expense}
              total={d.total_expense}
              totalLabel="Total expense"
              byId={byId}
              className="min-w-0 flex-1"
              testID="ie-expense"
            />
          </View>
        </>
      ) : null}
    </ReportPage>
  );
}
