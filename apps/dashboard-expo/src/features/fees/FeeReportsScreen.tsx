/**
 * Fee Reports (mockup "Accounts and fees redesign", Fee reports). Collected: the total, receipts
 * and waivers for a range, then the same money by fee, class, account and day. Still owed: who in
 * a class owes what, with monthly fees counted up to a month; a student opens in Collect fees.
 * Both download as a PDF. Amounts are the server's, parsed into paisa.
 * Live data: GET /api/fee-reports/{collection,dues}[/pdf].
 */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Check, Download, Search, TriangleAlert, type LucideIcon } from '@/components/ui/icons';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { plural } from '@/features/admin/errors';
import { dueMonth, feeYears, monthName } from '@/features/fees/model';
import {
  Amount,
  FilterSelect,
  FinancePage,
  ListRow,
  TableFoot,
  TableHead,
  TableRow,
  type Col,
} from '@/features/finance/kit';
import { useFinanceKey } from '@/features/finance/queries';
import { usePdf } from '@/features/finance/usePdf';
import { formatDay, todayYmd } from '@/features/holidays/model';
import { Card, DOT, Stat, StateMessage } from '@/features/platform/kit';
import { ALL_CLASSES } from '@/features/school-classes/model';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { pdfFileName } from '@/lib/files/pdf-name';
import { formatMoney, formatTaka, sumPaisa, ZERO, type Paisa } from '@/lib/money/money';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

type Tab = 'collection' | 'dues';
const FIRST_DAYS = 3;

export function FeeReportsScreen() {
  const [tab, setTab] = useState<Tab>('collection');
  const phone = useBreakpoint() === 'mobile';
  const tabs = (
    <SegmentedControl<Tab>
      accessibilityLabel="Report"
      fill={phone}
      value={tab}
      onChange={setTab}
      segments={[
        { value: 'collection', label: 'Collected', testID: 'fee-report-tabs-collection' },
        { value: 'dues', label: 'Still owed', testID: 'fee-report-tabs-dues' },
      ]}
    />
  );
  return tab === 'collection' ? <Collected tabs={tabs} /> : <StillOwed tabs={tabs} />;
}

/** Page frame shared by both tabs: the PDF button in the header (at the end on phones). */
function Frame({
  tabs,
  filters,
  pdf,
  onRefresh,
  refreshing,
  children,
}: {
  tabs: ReactNode;
  filters: ReactNode;
  pdf: { disabled: boolean; onPress: () => void };
  onRefresh?: () => void;
  refreshing: boolean;
  children: ReactNode;
}) {
  const phone = useBreakpoint() === 'mobile';
  const button = (
    <Button
      variant="outline"
      size={phone ? 'lg' : 'default'}
      icon={Download}
      label="Download PDF"
      disabled={pdf.disabled}
      onPress={pdf.onPress}
      testID="fee-report-pdf"
    />
  );
  return (
    <FinancePage
      title="Fee reports"
      description="What was collected, and who still owes."
      actions={button}
      onRefresh={onRefresh}
      refreshing={refreshing}
    >
      {phone ? (
        <>
          {tabs}
          {filters}
        </>
      ) : (
        <View className="flex-row flex-wrap items-center justify-between gap-3">
          {tabs}
          <View className="flex-row flex-wrap items-center gap-3">{filters}</View>
        </View>
      )}
      {children}
      {phone ? button : null}
    </FinancePage>
  );
}

function Failed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card>
      <StateMessage
        icon={TriangleAlert}
        tone="red"
        title="Couldn't load the report"
        text={message}
        action={<Button label="Try again" onPress={onRetry} />}
      />
    </Card>
  );
}

// ---- Collected ----------------------------------------------------------------------------

interface Line {
  key: string;
  name: string;
  count?: number;
  waived?: Paisa;
  total: Paisa;
}

function Collected({ tabs }: { tabs: ReactNode }) {
  const { fees } = useApi();
  const { label } = useSchoolClasses();
  const key = useFinanceKey();
  const pdf = usePdf();
  const phone = useBreakpoint() === 'mobile';
  const wide = useWindowDimensions().width >= 1200;
  const [from, setFrom] = useState(`${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(todayYmd());
  const [allDays, setAllDays] = useState(false);
  const ready = from.length === 10 && to.length === 10;
  const q = useQuery({
    queryKey: key('fee-collection', from, to),
    queryFn: () => fees.collection(from, to),
    enabled: ready,
  });
  const d = q.data;
  const range = `${formatDay(from).replace(` ${to.slice(0, 4)}`, '')} to ${formatDay(to)}`;
  const byFee: Line[] = (d?.by_head ?? []).map((h) => ({
    key: String(h.fee_head_id),
    name: h.name,
    waived: h.waiver,
    total: h.total,
  }));
  const byClass: Line[] = (d?.by_class ?? []).map((c) => ({
    key: String(c.class),
    name: label(c.class),
    count: c.count,
    total: c.total,
  }));
  const byAccount: Line[] = (d?.by_account ?? []).map((a) => ({
    key: String(a.deposit_head_id),
    name: a.name,
    total: a.total,
  }));
  const byDay: Line[] = [...(d?.by_day ?? [])]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((x) => ({ key: x.date, name: formatDay(x.date), count: x.count, total: x.total }));
  const waived = sumPaisa(byFee, (r) => r.waived ?? ZERO);
  const shared = { loading: q.isPending, phone };
  const moreDays =
    byDay.length > FIRST_DAYS ? (
      <Button
        variant="ghost"
        size="sm"
        label={allDays ? 'Show fewer days' : `Show all ${byDay.length} days`}
        onPress={() => setAllDays(!allDays)}
        className="-ml-2 px-2"
        testID="fee-all-days"
      />
    ) : null;
  const blocks = [
    <Breakdown key="f" title="By fee" first="Fee" rows={byFee} {...shared} />,
    <Breakdown key="c" title="By class" first="Class" rows={byClass} {...shared} />,
    <Breakdown key="a" title="By account" first="Account" rows={byAccount} {...shared} />,
    <Breakdown
      key="d"
      title="By day"
      first="Day"
      rows={allDays ? byDay : byDay.slice(0, FIRST_DAYS)}
      foot={moreDays}
      {...shared}
    />,
  ];

  return (
    <Frame
      tabs={tabs}
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
      pdf={{
        disabled: !d || pdf.busy,
        onPress: () =>
          void pdf.run(
            () => fees.collectionPdf(from, to),
            pdfFileName(['fee-collection', from, to]),
          ),
      }}
      filters={
        <View className="flex-row gap-3">
          <View className={phone ? 'min-w-0 flex-1' : 'w-[180px]'}>
            <DateInput prefix="From" label="From" value={from} onChange={setFrom} />
          </View>
          <View className={phone ? 'min-w-0 flex-1' : 'w-[170px]'}>
            <DateInput prefix="To" label="To" value={to} onChange={setTo} />
          </View>
        </View>
      }
    >
      {q.isError && !d ? (
        <Failed message={q.error.message} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <View className="flex-row gap-4" testID="collection-total">
            <Stat
              label="Collected"
              value={formatTaka(d?.total ?? ZERO)}
              sub={range}
              dot={DOT.green}
              loading={q.isPending}
              compact={phone}
            />
            {phone ? null : (
              <>
                <Stat
                  label="Receipts"
                  value={(d?.count ?? 0).toLocaleString('en-IN')}
                  sub="All classes"
                  loading={q.isPending}
                />
                <Stat
                  label="Waived"
                  value={formatTaka(waived)}
                  sub="Taken off by waivers"
                  loading={q.isPending}
                />
              </>
            )}
          </View>
          {d && d.count === 0 ? (
            <Card>
              <StateMessage
                icon={Search}
                title="Nothing collected in these dates"
                text="Try wider dates."
              />
            </Card>
          ) : wide ? (
            [0, 2].map((i) => (
              <View key={i} className="flex-row items-start gap-6">
                {blocks.slice(i, i + 2)}
              </View>
            ))
          ) : (
            blocks
          )}
        </>
      )}
    </Frame>
  );
}

function Breakdown({
  title,
  first,
  rows,
  loading,
  phone,
  foot,
}: {
  title: string;
  first: string;
  rows: readonly Line[];
  loading: boolean;
  phone: boolean;
  /** Replaces the totals row (the day list shows only some days). */
  foot?: ReactNode;
}) {
  const wide = useWindowDimensions().width >= 1200;
  const waived = rows.some((r) => r.waived !== undefined);
  const counted = rows.some((r) => r.count !== undefined);
  const cols: Col[] = [
    { label: first, w: waived || counted ? 44 : 60 },
    ...(waived ? [{ label: 'Waived', w: 26, right: true }] : []),
    ...(counted ? [{ label: 'Receipts', w: 26, right: true }] : []),
    { label: 'Collected', w: waived || counted ? 30 : 40, right: true },
  ];
  const count = rows.reduce((n, r) => n + (r.count ?? 0), 0);
  const total = sumPaisa(rows, (r) => r.total);
  return (
    <Card
      flush
      title={title}
      className={cn('min-w-0', wide && 'flex-1')}
      testID={`fee-${title.replace(' ', '-').toLowerCase()}`}
    >
      {loading ? (
        <View className="gap-4 p-5">
          <Skeleton height={18} />
          <Skeleton height={18} />
          <Skeleton height={18} />
        </View>
      ) : phone ? (
        <>
          {rows.map((r, i) => (
            <View
              key={r.key}
              className={cn(
                'min-h-[46px] flex-row items-center gap-3 px-5 py-1.5',
                i > 0 && 'border-t border-slate-100',
              )}
            >
              <Text numberOfLines={1} className="min-w-0 flex-1 text-[15px] leading-[22px]">
                {r.name}
              </Text>
              {r.count !== undefined ? (
                <Text className="text-[13px] text-slate-500">{plural(r.count, 'receipt')}</Text>
              ) : null}
              <Amount value={r.total} strong className="text-[15px]" />
            </View>
          ))}
          {foot ? <View className="border-t border-slate-100 px-5 py-2">{foot}</View> : null}
        </>
      ) : (
        <>
          <TableHead cols={cols} />
          {rows.map((r) => (
            <TableRow
              key={r.key}
              cols={cols}
              height={44}
              cells={[
                r.name,
                ...(waived ? [<Amount key="w" value={r.waived ?? ZERO} muted />] : []),
                ...(counted ? [(r.count ?? 0).toLocaleString('en-IN')] : []),
                <Amount key="t" value={r.total} strong />,
              ]}
            />
          ))}
          {foot === undefined || foot === null ? (
            <TableFoot
              cols={cols}
              cells={[
                'Total',
                ...(waived
                  ? [<Amount key="w" value={sumPaisa(rows, (r) => r.waived ?? ZERO)} strong />]
                  : []),
                ...(counted ? [count.toLocaleString('en-IN')] : []),
                <Amount key="t" value={total} strong />,
              ]}
            />
          ) : (
            <View className="h-[52px] justify-center border-t border-slate-200 bg-slate-50 px-5">
              {foot}
            </View>
          )}
        </>
      )}
    </Card>
  );
}

// ---- Still owed ---------------------------------------------------------------------------

const OWED: readonly Col[] = [
  { label: 'Roll', w: 10 },
  { label: 'Student', w: 28 },
  { label: 'Charged', w: 15, right: true },
  { label: 'Waived', w: 14, right: true },
  { label: 'Paid', w: 15, right: true },
  { label: 'Owes', w: 18, right: true },
];

function StillOwed({ tabs }: { tabs: ReactNode }) {
  const { fees } = useApi();
  const { realSections, classOptions, label } = useSchoolClasses();
  const key = useFinanceKey();
  const router = useRouter();
  const pdf = usePdf();
  const phone = useBreakpoint() === 'mobile';
  const [year, setYear] = useState(new Date().getFullYear());
  const [cls, setCls] = useState<number | null>(null);
  const [section, setSection] = useState('');
  // Up to the session's last due month: all of a past year, none of a coming one (the picker's
  // first month is the least it can show).
  const uptoFor = (y: number) => Math.max(1, dueMonth(y));
  const [upto, setUpto] = useState(() => uptoFor(year));
  const params = { year, class: cls!, section: section || undefined, upto_month: upto };
  const q = useQuery({
    queryKey: key('fee-dues', params),
    queryFn: () => fees.dues(params),
    enabled: cls !== null,
  });
  const d = q.data;
  const rows = d?.rows ?? [];
  const sections = realSections(cls);
  const where = cls === null ? '' : label(cls, section);
  const roll = (r: { section: string; roll: number }) =>
    r.section ? `${r.section}-${r.roll}` : String(r.roll);
  const open = (id: number) =>
    router.push({
      pathname: '/fees/collect',
      params: { student: String(id), year: String(year) },
    });
  const w = (px: string) => (phone ? 'min-w-[46%] flex-1' : px);
  const state = (icon: LucideIcon, title: string, text: string) => (
    <Card>
      <StateMessage icon={icon} title={title} text={text} />
    </Card>
  );

  return (
    <Frame
      tabs={tabs}
      onRefresh={cls === null ? undefined : () => void q.refetch()}
      refreshing={q.isRefetching}
      pdf={{
        disabled: !d || pdf.busy,
        onPress: () =>
          void pdf.run(
            () => fees.duesPdf(params),
            pdfFileName(['fee-dues', year, `class-${cls}`, section]),
          ),
      }}
      filters={
        <View className={cn('flex-row flex-wrap', phone ? 'gap-2' : 'gap-3')}>
          <FilterSelect
            label="Session"
            testID="fee-year"
            value={year}
            onChange={(y) => {
              setYear(y);
              setUpto(uptoFor(y));
            }}
            options={feeYears().map((y) => ({ value: y, label: String(y) }))}
            className={w('w-[146px]')}
          />
          <FilterSelect
            label="Class"
            testID="fee-class"
            value={cls ?? ALL_CLASSES}
            onChange={(c) => {
              setCls(c === ALL_CLASSES ? null : c);
              setSection('');
            }}
            options={[{ value: ALL_CLASSES, label: 'Pick one' }, ...classOptions]}
            className={w('w-[170px]')}
          />
          {sections.length ? (
            <FilterSelect
              label="Section"
              value={section}
              onChange={setSection}
              options={[
                { value: '', label: 'All' },
                ...sections.map((s) => ({ value: s, label: s })),
              ]}
              className={w('w-[140px]')}
            />
          ) : null}
          <FilterSelect
            label="Up to"
            value={upto}
            onChange={setUpto}
            options={Array.from({ length: 12 }, (_, i) => ({
              value: i + 1,
              label: monthName(i + 1),
            }))}
            className={w('w-[165px]')}
          />
        </View>
      }
    >
      {cls === null ? (
        state(Search, 'Pick a class', 'Then see who still owes, and how much.')
      ) : q.isError && !d ? (
        <Failed message={q.error.message} onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <Card>
          <View className="gap-5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} height={20} />
            ))}
          </View>
        </Card>
      ) : rows.length === 0 ? (
        state(Check, `${where} is fully paid`, `Everyone has paid up to ${monthName(upto)}.`)
      ) : phone ? (
        <>
          <View className="flex-row items-center gap-2 px-1" testID="dues-total">
            <Text className="flex-1 text-[14px] text-slate-500">
              {`${plural(rows.length, 'student owes', 'students owe')}`}
            </Text>
            <Text weight="bold" tabular className="text-[18px] leading-[26px] text-red-700">
              {formatMoney(d!.total_due)}
            </Text>
          </View>
          <Card flush testID="fee-dues-report">
            {rows.map((r, i) => (
              <ListRow
                key={r.student_id}
                first={i === 0}
                title={r.name}
                sub={`${roll(r)} · Paid ${formatMoney(r.paid)}`}
                right={<Amount value={r.due} strong className="text-[15px] text-red-700" />}
                onPress={() => open(r.student_id)}
              />
            ))}
          </Card>
        </>
      ) : (
        <Card
          flush
          testID="fee-dues-report"
          title={`${plural(rows.length, 'student')} in ${where} still ${rows.length === 1 ? 'owes' : 'owe'}`}
          sub={`Monthly fees counted up to ${monthName(upto)}`}
          right={
            <Text weight="bold" tabular className="text-[20px] text-red-700" testID="dues-total">
              {formatTaka(d!.total_due)}
            </Text>
          }
        >
          <TableHead cols={OWED} />
          {rows.map((r) => (
            <TableRow
              key={r.student_id}
              cols={OWED}
              height={52}
              onPress={() => open(r.student_id)}
              cells={[
                roll(r),
                <Text key="n" weight="semibold" numberOfLines={1} className="text-[14px]">
                  {r.name}
                </Text>,
                <Amount key="c" value={r.charge} />,
                <Amount key="w" value={r.waiver} dash />,
                <Amount key="p" value={r.paid} />,
                <Amount key="d" value={r.due} strong className="text-red-700" />,
              ]}
            />
          ))}
          <TableFoot
            cols={OWED}
            cells={[
              '',
              'Total',
              <Amount key="c" value={sumPaisa(rows, (r) => r.charge)} strong />,
              <Amount key="w" value={sumPaisa(rows, (r) => r.waiver)} strong dash />,
              <Amount key="p" value={sumPaisa(rows, (r) => r.paid)} strong />,
              <Amount key="d" value={d!.total_due} strong className="text-red-700" />,
            ]}
          />
        </Card>
      )}
    </Frame>
  );
}
