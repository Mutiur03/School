/**
 * Ledger (mockup "Accounts and fees redesign", Reports): every movement in one account with the
 * balance after each. Cash and bank accounts say In and Out beside debit and credit. The balance
 * is on the account's own side, so it reads as a plain amount and turns red on the other side.
 * Phones show the newest first, with the balance now on top.
 * Live data: GET /api/acc-reports/ledger?head_id&from&to.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { ClipboardList } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { headOptions, naturalBalance } from '@/features/accounts/model';
import { ledgerSheet } from '@/features/accounts/report-export';
import { ReportDates, ReportPage, useReportDates } from '@/features/accounts/report-ui';
import { monthStartYmd } from '@/features/fees/model';
import {
  Amount,
  FilterSelect,
  ListRow,
  TableFoot,
  TableHead,
  TableRow,
  TwoLine,
  type Col,
} from '@/features/finance/kit';
import { useAccHeads, useFinanceKey } from '@/features/finance/queries';
import { formatDay, todayYmd } from '@/features/holidays/model';
import { Card, StateMessage } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { LedgerRow } from '@/lib/api';
import { formatMoney, sumPaisa } from '@/lib/money/money';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

const cols = (cash: boolean): readonly Col[] => [
  { label: 'Date', w: 10 },
  { label: 'Voucher', w: 12 },
  { label: 'What for', w: 33 },
  { label: cash ? 'In (debit)' : 'Debit', w: 15, right: true },
  { label: cash ? 'Out (credit)' : 'Credit', w: 15, right: true },
  { label: 'Balance', w: 15, right: true },
];
/** Rows drawn at first and added by "Show more". */
const PAGE = 200;

export function LedgerScreen() {
  const { accounts } = useApi();
  const key = useFinanceKey();
  const phone = useBreakpoint() === 'mobile';
  const heads = useAccHeads();
  const list = heads.data ?? [];
  const [headId, setHeadId] = useState(0);
  const [shown, setShown] = useState(PAGE);
  const dates = useReportDates(monthStartYmd());
  const { from, to } = dates;
  // The closing row is the balance at the end of the range: "now" only when the range runs to today.
  const closingLabel = to >= todayYmd() ? 'Balance now' : `Balance on ${formatDay(to)}`;
  const params = { head_id: headId, ...dates.params };
  const q = useQuery({
    queryKey: key('acc-report', 'ledger', params),
    queryFn: () => accounts.ledger(params),
    enabled: headId > 0,
  });
  const d = q.data;
  const head = list.find((h) => h.id === headId);
  const cash = !!head?.is_cash_bank;
  const COLS = cols(cash);
  const pick = (id: number) => {
    setHeadId(id);
    setShown(PAGE);
  };
  const what = (r: LedgerRow) => r.narration || r.note || '–';
  const day = (ymd: string) =>
    from.slice(0, 4) === to.slice(0, 4) ? formatDay(ymd).replace(/ \d{4}$/, '') : formatDay(ymd);
  const natural = (v: LedgerRow['balance']) => (d ? naturalBalance(v, d.head.type) : v);
  const bold = (s: string) => (
    <Text weight="semibold" numberOfLines={1} className="text-[14px] leading-5">
      {s}
    </Text>
  );
  const quick = list.filter((h) => h.is_cash_bank && h.is_active).slice(0, 4);
  const more =
    d && d.rows.length > shown ? (
      <View className="flex-row items-center justify-center gap-3 border-t border-slate-100 p-3">
        <Text className="text-[13px] text-slate-500">{`Showing ${shown} of ${d.rows.length}`}</Text>
        <Button
          variant="outline"
          size="sm"
          label="Show more"
          onPress={() => setShown(shown + PAGE)}
        />
      </View>
    ) : null;

  return (
    <ReportPage
      title="Ledger"
      description="Every movement in one account, with the balance after each."
      sheet={d ? () => ledgerSheet(d, from, to) : null}
      filters={
        <ReportDates
          dates={dates}
          year={false}
          lead={
            <FilterSelect
              label="Account"
              className={phone ? undefined : 'w-[300px]'}
              value={headId}
              text={head?.name}
              onChange={pick}
              options={[...(headId ? [] : [{ value: 0, label: 'Pick one' }]), ...headOptions(list)]}
              testID="ledger-head"
            />
          }
        />
      }
      query={q}
      pick={
        headId ? undefined : (
          <StateMessage
            icon={ClipboardList}
            title="Which account?"
            text={quick.length ? 'Pick one above, or start with one of these.' : 'Pick one above.'}
            action={
              quick.length ? (
                <View className="flex-row flex-wrap justify-center gap-2">
                  {quick.map((h) => (
                    <Button
                      key={h.id}
                      variant="outline"
                      label={h.name}
                      onPress={() => pick(h.id)}
                      testID={`ledger-pick-${h.id}`}
                    />
                  ))}
                </View>
              ) : undefined
            }
          />
        )
      }
      empty={!!d && d.rows.length === 0 && !d.opening}
    >
      {!d ? null : phone ? (
        <View className="gap-3" testID="ledger">
          <View className="flex-row items-center gap-3 px-1" testID="ledger-closing">
            <Text className="min-w-0 flex-1 text-[14px] text-slate-500">{closingLabel}</Text>
            <Amount value={natural(d.closing)} strong className="text-[18px] leading-6" />
          </View>
          <Card flush>
            {[...d.rows]
              .reverse()
              .slice(0, shown)
              .map((r, i) => (
                <ListRow
                  key={`${r.voucher_id}-${i}`}
                  first={i === 0}
                  title={what(r)}
                  sub={`${r.voucher_no} · ${day(r.date)}`}
                  right={
                    <View className="items-end">
                      <Text
                        weight="semibold"
                        tabular
                        className={cn(
                          'text-[15px] leading-[22px]',
                          cash && r.debit > 0 && 'text-green-700',
                        )}
                      >
                        {cash
                          ? `${r.debit ? '+' : '-'}${formatMoney(r.debit || r.credit)}`
                          : `${r.debit ? 'Dr' : 'Cr'} ${formatMoney(r.debit || r.credit)}`}
                      </Text>
                      <Amount
                        value={natural(r.balance)}
                        muted
                        className="text-[13px] leading-[18px]"
                      />
                    </View>
                  }
                />
              ))}
            {more}
            <View
              className={cn(
                'min-h-12 flex-row items-center gap-3 bg-slate-50 px-4',
                d.rows.length > 0 && 'border-t border-slate-200',
              )}
              testID="ledger-opening"
            >
              <Text className="min-w-0 flex-1 text-[14px] text-slate-700">
                {`Balance before ${day(from)}`}
              </Text>
              <Amount value={natural(d.opening)} strong />
            </View>
          </Card>
        </View>
      ) : (
        <Card flush testID="ledger">
          <TableHead cols={COLS} />
          <TableRow
            testID="ledger-opening"
            cols={COLS}
            height={48}
            cells={[
              day(from),
              '',
              bold('Balance before'),
              '',
              '',
              <Amount key="b" value={natural(d.opening)} strong />,
            ]}
          />
          {d.rows.slice(0, shown).map((r, i) => (
            <TableRow
              key={`${r.voucher_id}-${i}`}
              cols={COLS}
              height={48}
              cells={[
                day(r.date),
                bold(r.voucher_no),
                <TwoLine
                  key="w"
                  plain
                  title={what(r)}
                  sub={r.narration && r.note ? r.note : undefined}
                />,
                r.debit ? (
                  <Amount key="d" value={r.debit} className={cn(cash && 'text-green-700')} />
                ) : (
                  ''
                ),
                r.credit ? <Amount key="c" value={r.credit} /> : '',
                <Amount key="b" value={natural(r.balance)} strong />,
              ]}
            />
          ))}
          {more}
          <TableFoot
            testID="ledger-closing"
            cols={COLS}
            cells={[
              day(to),
              '',
              closingLabel,
              <Amount key="d" value={sumPaisa(d.rows, (r) => r.debit)} strong />,
              <Amount key="c" value={sumPaisa(d.rows, (r) => r.credit)} strong />,
              <Amount key="b" value={natural(d.closing)} strong className="text-[16px]" />,
            ]}
          />
        </Card>
      )}
    </ReportPage>
  );
}
