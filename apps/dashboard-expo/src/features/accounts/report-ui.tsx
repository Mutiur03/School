/**
 * Shared frame of the account reports (mockup "Accounts and fees redesign", Reports): the filter
 * row, one loading / error / nothing-here message for all of them, and Export (in the header, at
 * the end of the page on phones), plus the amount list grouped under parent heads.
 */
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { BarChart3, Download, TriangleAlert } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { amountGroups, pickedYear, reportYears } from '@/features/accounts/model';
import type { CsvSheet } from '@/features/accounts/report-export';
import {
  Amount,
  FilterSelect,
  FinancePage,
  TableFoot,
  TableRow,
  type Col,
} from '@/features/finance/kit';
import { todayYmd } from '@/features/holidays/model';
import { Card, StateMessage } from '@/features/platform/kit';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import type { AccHead, AmountRow } from '@/lib/api';
import { saveCsv } from '@/lib/files/csv';
import type { Paisa } from '@/lib/money/money';
import { cn } from '@/lib/utils';

/** From / To of a report, 1 January to today at first; half-typed dates are left out. */
export function useReportDates(start = `${todayYmd().slice(0, 4)}-01-01`) {
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(todayYmd());
  return {
    from,
    to,
    setFrom,
    setTo,
    params: {
      from: from.length === 10 ? from : undefined,
      to: to.length === 10 ? to : undefined,
    },
  };
}

/** Year shortcut (wide screens), From and To, and anything else on the right. */
export function ReportDates({
  dates,
  year = true,
  lead,
  children,
}: {
  dates: ReturnType<typeof useReportDates>;
  year?: boolean;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  const phone = useBreakpoint() === 'mobile';
  const wide = useMinWidth('lg');
  const years = reportYears();
  const { from, to, setFrom, setTo } = dates;
  const fields = (
    <>
      <View className={phone ? 'min-w-0 flex-1' : 'w-[180px]'}>
        <DateInput prefix="From" label="From" value={from} onChange={setFrom} />
      </View>
      <View className={phone ? 'min-w-0 flex-1' : 'w-[165px]'}>
        <DateInput prefix="To" label="To" value={to} onChange={setTo} />
      </View>
    </>
  );
  if (phone)
    return (
      <View className="gap-3">
        {lead}
        <View className="flex-row gap-2">{fields}</View>
        {children}
      </View>
    );
  return (
    <View className="flex-row flex-wrap items-center gap-3">
      {lead}
      {year && wide ? (
        <FilterSelect
          label="Year"
          className="w-[140px]"
          value={
            pickedYear(from, to, years) ??
            (from === `${to.slice(0, 4)}-01-01` && to === todayYmd() ? Number(to.slice(0, 4)) : 0)
          }
          onChange={(y) => {
            if (!y) return;
            setFrom(`${y}-01-01`);
            // The running year is up to today, as the page opens.
            setTo(todayYmd().startsWith(String(y)) ? todayYmd() : `${y}-12-31`);
          }}
          options={[
            { value: 0, label: 'Own dates' },
            ...years.map((y) => ({ value: y, label: String(y) })),
          ]}
          testID="report-year"
        />
      ) : null}
      {fields}
      {children ? <View className="grow flex-row justify-end">{children}</View> : null}
    </View>
  );
}

/** Page of one report: filters, then its body once there is something to show. */
export function ReportPage({
  title,
  description,
  sheet,
  filters,
  query,
  pick,
  empty,
  children,
}: {
  title: string;
  description: string;
  /** The rows as CSV; null while there is nothing to export. */
  sheet: (() => CsvSheet) | null;
  filters: ReactNode;
  query: {
    isPending: boolean;
    isError: boolean;
    data: unknown;
    error: { message: string } | null;
    isRefetching: boolean;
    refetch: () => unknown;
  };
  /** Shown instead of the report until something is picked (ledger account). */
  pick?: ReactNode;
  empty?: boolean;
  children: ReactNode;
}) {
  const toast = useToast();
  const phone = useBreakpoint() === 'mobile';
  const ready = !pick && !!query.data && !empty;
  const exportButton = (
    <Button
      variant="outline"
      size={phone ? 'lg' : 'default'}
      icon={Download}
      label="Export"
      accessibilityLabel="Export as a CSV file"
      testID="export-csv"
      onPress={() => {
        if (!sheet) return;
        const s = sheet();
        void saveCsv(s.fileName, s.headers, s.rows)
          .then((r) => {
            if (r === 'unavailable') toast.error('Saving files is not available on this device.');
          })
          .catch(() => toast.error('Could not save the file.'));
      }}
    />
  );
  const canExport = ready && !!sheet;
  return (
    <FinancePage
      title={title}
      description={description}
      actions={canExport ? exportButton : undefined}
      onRefresh={pick ? undefined : () => void query.refetch()}
      refreshing={query.isRefetching}
    >
      {filters}
      {pick ? (
        <Card>{pick}</Card>
      ) : query.isError && !query.data ? (
        <Card>
          <StateMessage
            icon={TriangleAlert}
            tone="red"
            title="Couldn't load the report"
            text={query.error?.message}
            action={<Button label="Try again" onPress={() => void query.refetch()} />}
          />
        </Card>
      ) : !query.data ? (
        <Card flush>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <View
              key={i}
              className={cn('h-12 justify-center px-5', i > 0 && 'border-t border-slate-100')}
            >
              <Skeleton height={18} />
            </View>
          ))}
        </Card>
      ) : empty ? (
        <Card>
          <StateMessage
            icon={BarChart3}
            title="Nothing recorded in these dates"
            text="Try wider dates. Fees you collect and vouchers you save show up here by themselves."
            testID="report-none"
          />
        </Card>
      ) : (
        children
      )}
      {phone && canExport ? exportButton : null}
    </FinancePage>
  );
}

const COLS: readonly Col[] = [
  { label: '', w: 62 },
  { label: '', w: 38, right: true },
];

/**
 * A titled list of amounts with its total, rows under their parent head with a subtotal. Phones
 * put the title above the card and leave the total to the last row.
 */
export function AmountCard({
  title,
  rows,
  total,
  totalLabel,
  byId,
  extra,
  className,
  testID,
}: {
  title: string;
  rows: readonly AmountRow[];
  total: Paisa;
  totalLabel: string;
  byId: ReadonlyMap<number, AccHead>;
  extra?: { label: string; value: Paisa };
  className?: string;
  testID?: string;
}) {
  const phone = useBreakpoint() === 'mobile';
  const groups = amountGroups(rows, byId);
  const line = (
    key: string | number,
    label: string,
    value: Paisa,
    o: { sub?: boolean; group?: boolean } = {},
  ) => (
    <TableRow
      key={key}
      cols={COLS}
      height={44}
      cells={[
        <Text
          key="l"
          numberOfLines={2}
          weight={o.group ? 'semibold' : 'regular'}
          className="text-[14px] leading-5 text-slate-700"
          style={{ paddingLeft: o.sub ? 20 : 0 }}
        >
          {label}
        </Text>,
        <Amount key="v" value={value} strong={o.group} />,
      ]}
    />
  );
  const body = (
    <>
      {rows.length === 0 && !extra ? (
        <Text className="border-t border-slate-100 px-5 py-4 text-[14px] text-slate-500">
          Nothing here.
        </Text>
      ) : null}
      {groups.flatMap((g) => [
        ...(g.parent ? [line(`g${g.parent.id}`, g.parent.name, g.subtotal, { group: true })] : []),
        ...g.rows.map((r) => line(r.head_id, r.name, r.amount, { sub: !!g.parent })),
      ])}
      {extra ? line('extra', extra.label, extra.value) : null}
      <TableFoot
        cols={COLS}
        cells={[phone ? 'Total' : totalLabel, <Amount key="t" value={total} strong />]}
      />
    </>
  );
  if (phone)
    return (
      <View className="gap-2" testID={testID}>
        <Text weight="bold" accessibilityRole="header" className="px-1 text-[15px] leading-5">
          {title}
        </Text>
        <Card flush className="-mt-px">
          {body}
        </Card>
      </View>
    );
  return (
    <Card flush className={className} testID={testID}>
      <View className="h-14 flex-row items-center gap-3 px-5">
        <Text
          weight="semibold"
          accessibilityRole="header"
          numberOfLines={1}
          className="min-w-0 flex-1 text-[16px] leading-6"
        >
          {title}
        </Text>
        <Amount value={total} strong className="text-[16px]" />
      </View>
      {body}
    </Card>
  );
}
