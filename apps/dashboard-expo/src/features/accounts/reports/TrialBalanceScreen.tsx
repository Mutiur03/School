/**
 * Trial Balance (mockup "Accounts and fees redesign", Reports): every account's debit or credit
 * under its type, a line saying whether the two totals match, and by how much when they don't.
 * Short rolls each account into its parent and nets it, in paisa.
 * Live data: GET /api/acc-reports/trial-balance?from&to.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import {
  ACC_TYPES,
  TYPE_LABELS,
  trialBalanceNote,
  trialBalanceView,
  type TbRow,
} from '@/features/accounts/model';
import { trialBalanceSheet } from '@/features/accounts/report-export';
import { ReportDates, ReportPage, useReportDates } from '@/features/accounts/report-ui';
import { Amount, Note, TableFoot, TableHead, TableRow, type Col } from '@/features/finance/kit';
import { useAccHeads, useFinanceKey } from '@/features/finance/queries';
import { Cap, Card } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { ZERO, type Paisa } from '@/lib/money/money';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

const COLS: readonly Col[] = [
  { label: 'Account', w: 46 },
  { label: 'Debit', w: 27, right: true },
  { label: 'Credit', w: 27, right: true },
];

export function TrialBalanceScreen() {
  const { accounts } = useApi();
  const key = useFinanceKey();
  const phone = useBreakpoint() === 'mobile';
  const heads = useAccHeads();
  const dates = useReportDates();
  const { from, to, params } = dates;
  const [detail, setDetail] = useState<'full' | 'short'>('full');
  const q = useQuery({
    queryKey: key('acc-report', 'trial-balance', params),
    queryFn: () => accounts.trialBalance(params),
  });
  const view = trialBalanceView(q.data?.rows ?? [], heads.data ?? [], detail === 'short', {
    debit: q.data?.total_debit ?? ZERO,
    credit: q.data?.total_credit ?? ZERO,
  });
  const note = trialBalanceNote(view, phone);
  const groups = ACC_TYPES.map((type) => ({
    type,
    rows: view.rows.filter((r) => r.type === type),
  })).filter((g) => g.rows.length);
  const side = (v: Paisa) => (v ? <Amount value={v} /> : '');
  const name = (r: TbRow) => (
    <View className="min-w-0 max-w-full flex-row items-center gap-2">
      <Text
        numberOfLines={1}
        className="shrink text-[14px] leading-5 text-slate-700"
        style={{ paddingLeft: r.depth * 20 }}
      >
        {r.name}
      </Text>
      {r.code ? <Text className="text-[13px] text-slate-500">{r.code}</Text> : null}
    </View>
  );

  return (
    <ReportPage
      title="Trial balance"
      description="A check that every entry adds up. The two totals must match."
      sheet={q.data ? () => trialBalanceSheet(view, from, to) : null}
      filters={
        <ReportDates dates={dates}>
          <SegmentedControl<'full' | 'short'>
            accessibilityLabel="Detail"
            fill={phone}
            value={detail}
            onChange={setDetail}
            segments={[
              { value: 'full', label: 'Full', testID: 'tb-full' },
              { value: 'short', label: 'Short', testID: 'tb-short' },
            ]}
          />
        </ReportDates>
      }
      query={q}
      empty={q.data?.rows.length === 0}
    >
      <Note {...note} testID="tb-total" />
      {phone ? (
        <View className="gap-3" testID="trial-balance">
          {groups.map((g) => (
            <View key={g.type} className="gap-2">
              <Cap className="px-1">{TYPE_LABELS[g.type]}</Cap>
              <Card flush>
                {g.rows.map((r, i) => (
                  <View
                    key={r.head_id}
                    className={cn(
                      'min-h-11 flex-row items-center gap-2 px-4 py-1.5',
                      i > 0 && 'border-t border-slate-100',
                    )}
                  >
                    <Text
                      numberOfLines={1}
                      className="min-w-0 flex-1 text-[15px] leading-5"
                      style={{ paddingLeft: r.depth * 16 }}
                    >
                      {r.name}
                    </Text>
                    <Text
                      className="text-[13px] text-slate-500"
                      accessibilityLabel={r.debit ? 'Debit' : 'Credit'}
                    >
                      {r.debit ? 'Dr' : 'Cr'}
                    </Text>
                    <Amount value={r.debit || r.credit} className="text-[15px]" />
                  </View>
                ))}
              </Card>
            </View>
          ))}
        </View>
      ) : (
        <Card flush testID="trial-balance">
          <TableHead cols={COLS} />
          {groups.map((g) => (
            <View key={g.type}>
              <View className="border-t border-slate-200 bg-slate-50 px-5 pb-2 pt-2.5">
                <Cap>{TYPE_LABELS[g.type]}</Cap>
              </View>
              {g.rows.map((r) => (
                <TableRow
                  key={r.head_id}
                  cols={COLS}
                  height={40}
                  cells={[name(r), side(r.debit), side(r.credit)]}
                />
              ))}
            </View>
          ))}
          <TableFoot
            cols={COLS}
            cells={[
              'Total',
              <Amount key="d" value={view.debit} strong className="text-[16px]" />,
              <Amount
                key="c"
                value={view.credit}
                strong
                className={cn('text-[16px]', view.difference !== 0 && 'text-red-700')}
              />,
            ]}
          />
        </Card>
      )}
    </ReportPage>
  );
}
