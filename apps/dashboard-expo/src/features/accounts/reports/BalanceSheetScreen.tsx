/**
 * Balance Sheet (mockup "Accounts and fees redesign", Reports) in plain words: what the school
 * owns on one side, what it owes and its own funds on the other, and whether the two are equal
 * (compared in paisa). Live data: GET /api/acc-reports/balance-sheet?to.
 */
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { DateInput } from '@/components/ui/DateInput';
import { Text } from '@/components/ui/Text';
import { balanceSheetView } from '@/features/accounts/model';
import { balanceSheetSheet } from '@/features/accounts/report-export';
import { AmountCard, ReportPage } from '@/features/accounts/report-ui';
import { Amount, Note } from '@/features/finance/kit';
import { useAccHeads, useFinanceKey } from '@/features/finance/queries';
import { todayYmd } from '@/features/holidays/model';
import { Card } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { formatMoney } from '@/lib/money/money';
import { useApi } from '@/session/ApiProvider';

export function BalanceSheetScreen() {
  const { accounts } = useApi();
  const key = useFinanceKey();
  const phone = useBreakpoint() === 'mobile';
  const heads = useAccHeads();
  const byId = useMemo(() => new Map((heads.data ?? []).map((h) => [h.id, h])), [heads.data]);
  const [to, setTo] = useState(todayYmd());
  const params = { to: to.length === 10 ? to : undefined };
  const q = useQuery({
    queryKey: key('acc-report', 'balance-sheet', params),
    queryFn: () => accounts.balanceSheet(params),
  });
  const d = q.data;
  const v = d ? balanceSheetView(d) : null;
  const total = d ? `৳${formatMoney(d.total_assets)}` : '';
  return (
    <ReportPage
      title="Balance sheet"
      description="What the school owns, what it owes, and its own funds on one day."
      sheet={d ? () => balanceSheetSheet(d, to) : null}
      filters={
        <View className={phone ? undefined : 'w-[180px]'}>
          <DateInput prefix="On" label="On" value={to} onChange={setTo} testID="bs-date" />
        </View>
      }
      query={q}
      empty={!!d && !d.assets.length && !d.liabilities.length && !d.equity.length && !d.surplus}
    >
      {d && v ? (
        <>
          {!v.balanced ? (
            <Note
              tone="error"
              testID="bs-balance"
              title={`Out of balance by ৳${formatMoney(v.difference)}`}
              text="What the school owns doesn't equal what it owes plus its own funds. The trial balance shows where to look."
            />
          ) : phone ? (
            <Note
              tone="ok"
              testID="bs-balance"
              title="Balanced"
              text={`Both sides are ${total}.`}
            />
          ) : (
            <Note
              tone="ok"
              testID="bs-balance"
              text={`Balanced: what the school owns equals what it owes plus its own funds, ${total}.`}
            />
          )}
          <View className={phone ? 'gap-4' : 'flex-row items-start gap-6'}>
            <AmountCard
              title="What the school owns"
              rows={d.assets}
              total={d.total_assets}
              totalLabel="Total assets"
              byId={byId}
              className="min-w-0 flex-1"
              testID="bs-assets"
            />
            <View className={phone ? 'gap-4' : 'min-w-0 flex-1 gap-6'}>
              <AmountCard
                title="What it owes"
                rows={d.liabilities}
                total={v.liabilities}
                totalLabel="Total liabilities"
                byId={byId}
                testID="bs-liabilities"
              />
              <AmountCard
                title="Its own funds"
                rows={d.equity}
                total={v.equity}
                totalLabel="Total equity"
                byId={byId}
                extra={{
                  label: phone ? 'Left over this year' : 'Left over so far this year',
                  value: d.surplus,
                }}
                testID="bs-equity"
              />
              {phone ? null : (
                <Card flush>
                  <View className="h-14 flex-row items-center gap-3 px-5">
                    <Text weight="bold" className="min-w-0 flex-1 text-[14px] leading-5">
                      Owes plus own funds
                    </Text>
                    <Amount value={d.total_liabilities_equity} strong className="text-[16px]" />
                  </View>
                </Card>
              )}
            </View>
          </View>
        </>
      ) : null}
    </ReportPage>
  );
}
