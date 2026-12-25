/**
 * Fee Receipts (mockup "Accounts and fees redesign", Receipts): receipt number, class and dates in
 * one bar with the count and total, then the receipts under their day with each day's total. A row
 * opens the receipt (what it paid for, print, delete); its ⋯ menu prints or deletes straight away.
 * Phones keep the number search in view and the other filters in a sheet.
 * Live data: GET /api/fee-receipts (latest 500), GET /:id, GET /:id/pdf, DELETE /:id.
 */
import { useQuery } from '@tanstack/react-query';
import { usePageState } from '@/navigation/page-memory';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Icon } from '@/components/ui/Icon';
import {
  Banknote,
  Eye,
  Printer,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  XIcon,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { RowMenu } from '@/components/ui/RowMenu';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { plural } from '@/features/admin/errors';
import {
  Amount,
  FilterSelect,
  FinanceDialog,
  FinancePage,
  ListRow,
  MENU_BUTTON,
  Note,
  TableGroup,
  TableHead,
  TableRow,
  TwoLine,
  type Col,
} from '@/features/finance/kit';
import { useFinanceKey } from '@/features/finance/queries';
import { formatDay, todayYmd } from '@/features/holidays/model';
import { Cap, Card, StateMessage } from '@/features/platform/kit';
import { ALL_CLASSES } from '@/features/school-classes/model';
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useDebounced } from '@/hooks/useDebounced';
import type { FeeReceiptListItem } from '@/lib/api';
import { formatMoney, sumPaisa } from '@/lib/money/money';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import { accountNames, dayHeading, monthStartYmd, receiptDays } from './model';
import {
  DeleteReceiptDialog,
  ReceiptDialog,
  usePrintReceipt,
  type ReceiptRef,
} from './ReceiptDialog';

/** The server's cap on one list. */
const MAX_ROWS = 500;

const COLS: readonly Col[] = [
  { label: 'Receipt', w: 10 },
  { label: 'Student', w: 25 },
  { label: 'Class', w: 20 },
  { label: 'Received in', w: 25 },
  { label: 'Amount', w: 13, right: true },
  { label: '', w: 7, right: true },
];

/** The day's heading: its date over the first columns, its total over Amount. */
const DAY_COLS: readonly Col[] = [
  { label: 'Day', w: 80 },
  { label: 'Total', w: 13, right: true },
  { label: '', w: 7 },
];

export function FeeReceiptsScreen() {
  const { fees } = useApi();
  const { label, classOptions } = useSchoolClasses();
  const key = useFinanceKey();
  const router = useRouter();
  const print = usePrintReceipt();
  const phone = useBreakpoint() === 'mobile';
  // ?no=1284&date=2026-10-15: one receipt, linked from its voucher in the accounts.
  const link = useLocalSearchParams<{ no?: string; date?: string }>();
  const [from, setFrom] = usePageState('from', link.date ?? monthStartYmd());
  const [to, setTo] = usePageState('to', link.date ?? todayYmd());
  const [cls, setCls] = usePageState<number | null>('cls', null);
  const [receiptNo, setReceiptNo] = usePageState('receiptNo', link.no ?? '');
  const [sheet, setSheet] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<ReceiptRef | null>(null);
  const no = useDebounced(receiptNo, 250);
  const filters = {
    from: from.length === 10 ? from : undefined,
    to: to.length === 10 ? to : undefined,
    class: cls ?? undefined,
    receipt_no: no ? Number(no) : undefined,
  };
  const q = useQuery({
    queryKey: key('fee-receipts', filters),
    queryFn: () => fees.receipts(filters),
    staleTime: 15_000,
  });
  const receipts = q.data ?? [];
  const days = receiptDays(receipts);
  const total = sumPaisa(receipts, (r) => r.total);
  const today = todayYmd();
  const filtered = receiptNo !== '' || cls !== null || from !== monthStartYmd() || to !== today;
  const clear = () => {
    setReceiptNo('');
    setCls(null);
    setFrom(monthStartYmd());
    setTo(todayYmd());
  };

  const search = (
    <Input
      kind="number"
      value={receiptNo}
      onChangeText={(t) => setReceiptNo(t.replace(/\D/g, '').slice(0, 9))}
      placeholder="Receipt number"
      accessibilityLabel="Receipt number"
      testID="fee-receipt-no"
      style={{ height: phone ? 44 : 40, borderRadius: 10, fontSize: phone ? 16 : 14 }}
      leading={<Icon icon={Search} size={16} rawColor="#94a3b8" />}
      trailing={
        receiptNo ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear receipt number"
            onPress={() => setReceiptNo('')}
            hitSlop={8}
            className="h-8 w-8 items-center justify-center rounded-full active:opacity-60"
          >
            <Icon icon={XIcon} size={16} rawColor="#64748b" />
          </Pressable>
        ) : undefined
      }
    />
  );
  const classSelect = (
    <FilterSelect
      label="Class"
      testID="fee-class"
      value={cls ?? ALL_CLASSES}
      onChange={(c) => setCls(c === ALL_CLASSES ? null : c)}
      options={[{ value: ALL_CLASSES, label: 'All' }, ...classOptions]}
      className={phone ? undefined : 'w-[160px]'}
    />
  );
  const dates = (
    <>
      <View className={phone ? undefined : 'w-[180px]'}>
        <DateInput prefix="From" label="From" value={from} onChange={setFrom} />
      </View>
      <View className={phone ? undefined : 'w-[165px]'}>
        <DateInput prefix="To" label="To" value={to} onChange={setTo} />
      </View>
    </>
  );

  const menu = (r: FeeReceiptListItem) => {
    const ref = { id: r.id, receipt_no: r.receipt_no, name: r.student?.name };
    return (
      <RowMenu
        title={`Receipt #${r.receipt_no}`}
        testID={`fee-receipt-menu-${r.id}`}
        buttonClassName={MENU_BUTTON}
        items={[
          { icon: Eye, label: 'Open receipt', onPress: () => setOpenId(r.id) },
          { icon: Printer, label: 'Print', onPress: () => void print(ref) },
          ...(Platform.OS !== 'web'
            ? [{ icon: Share2, label: 'Share', onPress: () => void print(ref, 'share') }]
            : []),
          {
            icon: Trash2,
            label: 'Delete receipt',
            destructive: true,
            onPress: () => setDeleting(r),
          },
        ]}
      />
    );
  };

  const none = (
    <StateMessage
      icon={Search}
      testID="empty-state"
      title={
        receiptNo ? `No receipt #${receiptNo} in these dates` : 'No receipts for these filters'
      }
      text="Try wider dates, or clear the filters."
      action={
        filtered ? <Button variant="outline" label="Clear filters" onPress={clear} /> : undefined
      }
    />
  );
  const failed = (
    <StateMessage
      icon={TriangleAlert}
      tone="red"
      title="Couldn't load receipts"
      text={q.error?.message}
      action={<Button label="Try again" onPress={() => void q.refetch()} />}
    />
  );
  const loading = Array.from({ length: 5 }, (_, i) => (
    <View key={i} className="h-[60px] justify-center border-t border-slate-100 px-5">
      <Skeleton height={20} />
    </View>
  ));
  const capped =
    receipts.length >= MAX_ROWS ? (
      <Note text="These are the latest 500 receipts. Pick shorter dates to see older ones." />
    ) : null;

  return (
    <FinancePage
      title="Fee receipts"
      description="Every payment collected, newest first."
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
      actions={
        <Button
          icon={Banknote}
          label="Collect fees"
          onPress={() => router.push('/fees/collect')}
          testID="fee-receipts-collect"
        />
      }
    >
      {phone ? (
        <View className="gap-3" testID="fee-receipts">
          <View className="flex-row gap-2">
            <View className="min-w-0 flex-1">{search}</View>
            <Pressable
              testID="fee-receipts-filter"
              accessibilityRole="button"
              accessibilityLabel="Filters"
              onPress={() => setSheet(true)}
              className={cn(
                'h-11 w-11 items-center justify-center rounded-[10px] border bg-white',
                filtered ? 'border-slate-900' : 'border-slate-300',
              )}
            >
              <Icon icon={SlidersHorizontal} size={18} rawColor="#0f172a" />
            </Pressable>
          </View>
          {receipts.length ? (
            <View className="flex-row items-center gap-2 px-1" testID="fee-receipts-total">
              <Text numberOfLines={1} className="min-w-0 flex-1 text-[13px] text-slate-500">
                {`${formatDay(from)} to ${formatDay(to)} · ${plural(receipts.length, 'receipt')}`}
              </Text>
              <Text weight="bold" tabular className="text-[15px]">
                {formatMoney(total)}
              </Text>
            </View>
          ) : null}
          {capped}
          {q.isError && !q.data ? (
            <Card>{failed}</Card>
          ) : q.isPending ? (
            <Card flush>{loading}</Card>
          ) : receipts.length === 0 ? (
            <Card>{none}</Card>
          ) : (
            days.map((d) => (
              <View key={d.date} className="gap-3">
                <View className="flex-row items-center gap-2 px-1">
                  <Cap className="min-w-0 flex-1">{dayHeading(d.date, today)}</Cap>
                  <Text weight="bold" tabular className="text-[13px]">
                    {formatMoney(d.total)}
                  </Text>
                </View>
                <Card flush>
                  {d.rows.map((r, i) => (
                    <ListRow
                      key={r.id}
                      first={i === 0}
                      testID="fee-receipts-card"
                      title={r.student?.name ?? '–'}
                      sub={`#${r.receipt_no} · ${label(r.class, r.section)} · Roll ${r.roll}`}
                      right={<Amount value={r.total} strong className="text-[15px]" />}
                      onPress={() => setOpenId(r.id)}
                    />
                  ))}
                </Card>
              </View>
            ))
          )}
        </View>
      ) : (
        <>
          {capped}
          <Card flush testID="fee-receipts">
            <View className="flex-row flex-wrap items-center gap-3 p-4">
              <View className="w-[210px]">{search}</View>
              {classSelect}
              {dates}
              {receipts.length ? (
                <View
                  className="grow flex-row items-center justify-end gap-3"
                  testID="fee-receipts-total"
                >
                  <Text className="text-[14px] text-slate-500">
                    {plural(receipts.length, 'receipt')}
                  </Text>
                  <Text weight="bold" tabular className="text-[16px]">
                    {formatMoney(total)}
                  </Text>
                </View>
              ) : null}
            </View>
            {q.isError && !q.data ? (
              <View className="border-t border-slate-100">{failed}</View>
            ) : q.isPending ? (
              loading
            ) : receipts.length === 0 ? (
              <View className="border-t border-slate-100">{none}</View>
            ) : (
              <>
                <TableHead cols={COLS} />
                {days.map((d) => (
                  <View key={d.date}>
                    <TableGroup
                      cols={DAY_COLS}
                      cells={[
                        <View key="d" className="flex-row items-center gap-3">
                          <Text weight="semibold" className="text-[14px]">
                            {dayHeading(d.date, today)}
                          </Text>
                          <Text className="text-[13px] text-slate-500">
                            {plural(d.rows.length, 'receipt')}
                          </Text>
                        </View>,
                        <Text key="t" weight="bold" tabular className="text-[14px]">
                          {formatMoney(d.total)}
                        </Text>,
                        null,
                      ]}
                    />
                    {d.rows.map((r) => (
                      <TableRow
                        key={r.id}
                        testID="fee-receipts-row"
                        cols={COLS}
                        height={60}
                        onPress={() => setOpenId(r.id)}
                        cells={[
                          <Text key="n" weight="semibold" tabular className="text-[14px]">
                            {`#${r.receipt_no}`}
                          </Text>,
                          <TwoLine key="s" title={r.student?.name ?? '–'} />,
                          `${label(r.class, r.section)} · ${r.roll}`,
                          <TwoLine key="a" plain title={accountNames(r)} sub={r.voucher_no} />,
                          <Amount key="t" value={r.total} strong />,
                          menu(r),
                        ]}
                      />
                    ))}
                  </View>
                ))}
              </>
            )}
          </Card>
        </>
      )}

      <FinanceDialog
        open={sheet && phone}
        onClose={() => setSheet(false)}
        title="Filters"
        footer={
          <>
            <Button
              variant="outline"
              size="lg"
              label="Clear filters"
              disabled={!filtered}
              onPress={clear}
            />
            <Button size="lg" label="Done" onPress={() => setSheet(false)} />
          </>
        }
      >
        {classSelect}
        {dates}
      </FinanceDialog>
      <ReceiptDialog id={openId} onClose={() => setOpenId(null)} />
      <DeleteReceiptDialog receipt={deleting} onClose={() => setDeleting(null)} />
    </FinancePage>
  );
}
