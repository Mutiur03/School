/**
 * Cost Center Report (mockup "Accounts and fees redesign", Reports): income, expense and the
 * difference for each department, project or event, with an exact total.
 * Live data: GET /api/acc-reports/cost-center?from&to.
 */
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { costCenterTotals } from '@/features/accounts/model';
import { costCenterSheet } from '@/features/accounts/report-export';
import { ReportDates, ReportPage, useReportDates } from '@/features/accounts/report-ui';
import { Amount, TableFoot, TableHead, TableRow, type Col } from '@/features/finance/kit';
import { useFinanceKey } from '@/features/finance/queries';
import { Card } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { Paisa } from '@/lib/money/money';
import { useApi } from '@/session/ApiProvider';

const COLS: readonly Col[] = [
  { label: 'Cost center', w: 37 },
  { label: 'Income', w: 21, right: true },
  { label: 'Expense', w: 21, right: true },
  { label: 'Difference', w: 21, right: true },
];

export function CostCenterReportScreen() {
  const { accounts } = useApi();
  const key = useFinanceKey();
  const phone = useBreakpoint() === 'mobile';
  const dates = useReportDates();
  const { from, to, params } = dates;
  const q = useQuery({
    queryKey: key('acc-report', 'cost-center', params),
    queryFn: () => accounts.costCenterReport(params),
  });
  const rows = q.data ?? [];
  const t = costCenterTotals(rows);
  const card = (id: number | string, name: string, income: Paisa, expense: Paisa, net: Paisa) => (
    <Card key={id} flush testID="cc-report-card">
      <Text weight="bold" numberOfLines={1} className="px-4 pb-1 pt-3 text-[15px] leading-5">
        {name}
      </Text>
      {[
        { label: 'Income', value: income },
        { label: 'Expense', value: expense },
        { label: 'Difference', value: net, strong: true },
      ].map((l) => (
        <View key={l.label} className="h-8 flex-row items-center px-4">
          <Text
            weight={l.strong ? 'semibold' : 'regular'}
            className="min-w-0 flex-1 text-[14px] text-slate-700"
          >
            {l.label}
          </Text>
          <Amount value={l.value} strong={l.strong} dash={!l.strong} />
        </View>
      ))}
      <View className="h-2" />
    </Card>
  );
  return (
    <ReportPage
      title="Cost center report"
      description="Income and expense by department, project or event."
      sheet={q.data ? () => costCenterSheet(rows, from, to) : null}
      filters={<ReportDates dates={dates} />}
      query={q}
      empty={q.data?.length === 0}
    >
      {phone ? (
        <View className="gap-3" testID="cc-report">
          {rows.map((r) => card(r.cost_center_id, r.cost_center_name, r.income, r.expense, r.net))}
          {rows.length > 1 ? card('total', 'Total', t.income, t.expense, t.net) : null}
        </View>
      ) : (
        <Card flush testID="cc-report">
          <TableHead cols={COLS} />
          {rows.map((r) => (
            <TableRow
              key={r.cost_center_id}
              cols={COLS}
              height={52}
              cells={[
                <Text key="n" weight="semibold" numberOfLines={1} className="text-[14px] leading-5">
                  {r.cost_center_name}
                </Text>,
                <Amount key="i" value={r.income} dash />,
                <Amount key="e" value={r.expense} dash />,
                <Amount key="d" value={r.net} strong />,
              ]}
            />
          ))}
          <TableFoot
            testID="cc-total"
            cols={COLS}
            cells={[
              'Total',
              <Amount key="i" value={t.income} strong />,
              <Amount key="e" value={t.expense} strong />,
              <Amount key="d" value={t.net} strong />,
            ]}
          />
        </Card>
      )}
      <Text className="text-[13px] leading-[18px] text-slate-500">
        Only entries tagged with a cost center are counted here.
      </Text>
    </ReportPage>
  );
}
