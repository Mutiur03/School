/**
 * Vouchers (mockup "Accounts and fees redesign", Vouchers): every entry in the accounts, newest
 * first, with chips for the kind and a date range. Vouchers made by the system (fee receipts,
 * opening balances, year-end closing) or dated in a closed year show a lock and open read-only,
 * with the way to change them; the others open in the form.
 * Live data: GET/DELETE /api/vouchers, GET /api/acc-years (admin, this school).
 */
import type { VoucherType } from '@school/shared-schemas';
import { usePageState } from '@/navigation/page-memory';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DateInput } from '@/components/ui/DateInput';
import { Icon } from '@/components/ui/Icon';
import { ClipboardList, Lock, Pencil, Plus, Trash2, TriangleAlert } from '@/components/ui/icons';
import { RowMenu } from '@/components/ui/RowMenu';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import {
  VOUCHER_LABEL,
  VOUCHER_MODES,
  VOUCHER_TONE,
  deleteVoucherMessage,
  lockHelp,
  voucherLock,
} from '@/features/accounts/model';
import { VoucherForm } from '@/features/accounts/VoucherForm';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import {
  Amount,
  FinanceDialog,
  FinancePage,
  ListRow,
  MENU_BUTTON,
  Note,
  TableFoot,
  TableHead,
  TableRow,
  TwoLine,
  type Col,
} from '@/features/finance/kit';
import { MONEY_KEYS, useAccYears, useFinanceKey } from '@/features/finance/queries';
import { formatDay, todayYmd } from '@/features/holidays/model';
import { Card, FilterChips, Pill, StateMessage } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { Voucher } from '@/lib/api';
import { sumPaisa } from '@/lib/money/money';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

const COLS: readonly Col[] = [
  { label: 'Voucher', w: 14 },
  { label: 'Date', w: 11 },
  { label: 'Type', w: 12 },
  { label: 'What for', w: 38 },
  { label: 'Amount', w: 16, right: true },
  { label: '', w: 9, right: true },
];
const LINE_COLS: readonly Col[] = [
  { label: 'Account', w: 50 },
  { label: 'Debit', w: 25, right: true },
  { label: 'Credit', w: 25, right: true },
];
/** Rows drawn at first and added by "Show more": a busy year has thousands. */
const PAGE = 100;

/** "15 Oct", with the year only when it isn't this one. */
const day = (ymd: string) => {
  const text = formatDay(ymd);
  return ymd.slice(0, 4) === todayYmd().slice(0, 4) ? text.replace(/ \d{4}$/, '') : text;
};

export function VouchersScreen() {
  const { accounts } = useApi();
  const key = useFinanceKey();
  const phone = useBreakpoint() === 'mobile';
  const flight = useSingleFlight();
  const yearStart = `${todayYmd().slice(0, 4)}-01-01`;
  const [type, setType] = usePageState<VoucherType | 'all'>('type', 'all');
  const [from, setFrom] = usePageState('from', yearStart);
  const [to, setTo] = usePageState('to', todayYmd());
  const [shown, setShown] = usePageState('shown', PAGE);
  const filters = {
    type: type === 'all' ? undefined : type,
    from: from.length === 10 ? from : undefined,
    to: to.length === 10 ? to : undefined,
  };
  const q = useQuery({
    queryKey: key('vouchers', filters),
    queryFn: () => accounts.vouchers(filters),
  });
  const vouchers = q.data ?? [];
  const rows = vouchers.slice(0, shown);
  const filtered = type !== 'all' || from !== yearStart || to !== todayYmd();
  const years = useAccYears();
  const closedYears = new Set((years.data ?? []).filter((y) => y.closed).map((y) => y.year));
  // undefined = closed, null = new
  const [form, setForm] = useState<Voucher | null | undefined>(undefined);
  const [locked, setLocked] = useState<Voucher | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Voucher | null>(null);
  const remove = useAdminMutation({
    mutationFn: (id: number) => accounts.deleteVoucher(id),
    invalidate: MONEY_KEYS,
    success: 'Voucher deleted.',
    failure: 'Failed to delete the voucher.',
    onSuccess: () => {
      setDeleteTarget(null);
      setForm(undefined);
    },
  });

  const lockOf = (v: Voucher) => voucherLock(v, closedYears);
  const openVoucher = (v: Voucher) => (lockOf(v) ? setLocked(v) : setForm(v));
  const create = () => setForm(null);
  const add = <Button icon={Plus} label="New voucher" onPress={create} testID="new-voucher" />;

  const chips = (
    <FilterChips<VoucherType | 'all'>
      testID="voucher-type"
      value={type}
      onChange={(t) => {
        setType(t);
        setShown(PAGE);
      }}
      items={[
        { id: 'all', label: 'All' },
        ...VOUCHER_MODES.map((m) => ({ id: m.type, label: m.label })),
      ]}
    />
  );
  const dates = (
    <>
      <View className={phone ? 'min-w-0 flex-1' : 'w-[180px]'}>
        <DateInput prefix="From" label="From" value={from} onChange={setFrom} />
      </View>
      <View className={phone ? 'min-w-0 flex-1' : 'w-[165px]'}>
        <DateInput prefix="To" label="To" value={to} onChange={setTo} />
      </View>
    </>
  );
  const failed = (
    <StateMessage
      icon={TriangleAlert}
      tone="red"
      title="Couldn't load the vouchers"
      text={q.error?.message}
      action={<Button label="Try again" onPress={() => void q.refetch()} />}
    />
  );
  const none = filtered ? (
    <StateMessage
      icon={ClipboardList}
      title="No vouchers here"
      text="Try wider dates, or show all kinds."
      action={
        <Button
          variant="outline"
          label="Clear filters"
          onPress={() => {
            setType('all');
            setFrom(yearStart);
            setTo(todayYmd());
          }}
        />
      }
    />
  ) : (
    <StateMessage
      icon={ClipboardList}
      title="No vouchers yet"
      text="Write down each amount the school pays or receives. Fees you collect are added here by themselves."
      action={
        <Button icon={Plus} label="New voucher" onPress={create} testID="new-voucher-empty" />
      }
    />
  );
  const loading = [0, 1, 2, 3, 4, 5].map((i) => (
    <View key={i} className={cn('h-[60px] justify-center px-5', 'border-t border-slate-100')}>
      <Skeleton height={18} />
    </View>
  ));
  const more =
    vouchers.length > shown ? (
      <View className="flex-row items-center justify-center gap-3 border-t border-slate-100 p-3">
        <Text className="text-[13px] text-slate-500">
          {`Showing ${shown} of ${vouchers.length}`}
        </Text>
        <Button
          variant="outline"
          size="sm"
          label="Show more"
          onPress={() => setShown(shown + PAGE)}
          testID="vouchers-more"
        />
      </View>
    ) : null;

  return (
    <FinancePage
      title="Vouchers"
      description="Every entry in the accounts, newest first."
      actions={add}
      fab={
        vouchers.length || filtered
          ? { label: 'New voucher', onPress: create, testID: 'new-voucher' }
          : undefined
      }
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      {phone ? (
        <View className="gap-3" testID="vouchers">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="-mx-4 grow-0"
            contentContainerStyle={{ paddingHorizontal: 16 }}
          >
            {chips}
          </ScrollView>
          <View className="flex-row gap-2">{dates}</View>
          {q.isError && !q.data ? (
            <Card>{failed}</Card>
          ) : q.isPending ? (
            <Card flush>{loading}</Card>
          ) : vouchers.length === 0 ? (
            <Card>{none}</Card>
          ) : (
            <Card flush>
              {rows.map((v, i) => (
                <ListRow
                  key={v.id}
                  first={i === 0}
                  testID="vouchers-card"
                  title={v.narration || VOUCHER_LABEL[v.type]}
                  sub={`${v.voucher_no} · ${day(v.date)} · ${VOUCHER_LABEL[v.type]}`}
                  right={
                    <View className="flex-row items-center gap-1.5">
                      {lockOf(v) ? <Icon icon={Lock} size={14} rawColor="#94a3b8" /> : null}
                      <Amount value={v.total} strong className="text-[15px]" />
                    </View>
                  }
                  onPress={() => openVoucher(v)}
                />
              ))}
              {more}
            </Card>
          )}
        </View>
      ) : (
        <Card flush testID="vouchers">
          <View className="flex-row flex-wrap items-center gap-3 p-4">
            {chips}
            <View className="grow" />
            <View className="flex-row gap-3">{dates}</View>
          </View>
          {q.isError && !q.data ? (
            <View className="border-t border-slate-100">{failed}</View>
          ) : q.isPending ? (
            loading
          ) : vouchers.length === 0 ? (
            <View className="border-t border-slate-100">{none}</View>
          ) : (
            <>
              <TableHead cols={COLS} />
              {rows.map((v) => {
                const lock = lockOf(v);
                return (
                  <TableRow
                    key={v.id}
                    testID="vouchers-row"
                    cols={COLS}
                    height={60}
                    onPress={() => openVoucher(v)}
                    cells={[
                      <Text
                        key="n"
                        weight="semibold"
                        tabular
                        numberOfLines={1}
                        className="text-[14px] leading-5"
                      >
                        {v.voucher_no}
                      </Text>,
                      day(v.date),
                      <Pill key="t" label={VOUCHER_LABEL[v.type]} tone={VOUCHER_TONE[v.type]} />,
                      <TwoLine key="w" title={v.narration || '–'} sub={v.reference ?? undefined} />,
                      <Amount key="a" value={v.total} strong />,
                      lock ? (
                        <View
                          key="l"
                          className="h-9 w-9 items-center justify-center"
                          accessibilityLabel={`Locked: ${lock}`}
                        >
                          <Icon icon={Lock} size={16} rawColor="#94a3b8" />
                        </View>
                      ) : (
                        <RowMenu
                          key="m"
                          title={v.voucher_no}
                          buttonClassName={MENU_BUTTON}
                          items={[
                            { icon: Pencil, label: 'Edit', onPress: () => setForm(v) },
                            {
                              icon: Trash2,
                              label: 'Delete voucher',
                              destructive: true,
                              onPress: () => setDeleteTarget(v),
                            },
                          ]}
                        />
                      ),
                    ]}
                  />
                );
              })}
              {more}
            </>
          )}
        </Card>
      )}

      {form !== undefined && deleteTarget === null ? (
        <VoucherForm
          key={form?.id ?? 'new'}
          voucher={form}
          onClose={() => setForm(undefined)}
          onDelete={form ? () => setDeleteTarget(form) : undefined}
        />
      ) : null}
      <LockedVoucher
        voucher={locked}
        lock={locked ? lockOf(locked) : null}
        onClose={() => setLocked(null)}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Delete ${deleteTarget?.voucher_no ?? ''}?`}
        message={deleteTarget ? deleteVoucherMessage(deleteTarget) : ''}
        confirmLabel={remove.isPending ? 'Deleting…' : 'Delete voucher'}
        busy={remove.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() =>
          deleteTarget && void flight.run(() => remove.mutateAsync(deleteTarget.id)).catch(() => {})
        }
      />
    </FinancePage>
  );
}

/** Read-only: its lines, why it is locked and where to change it. */
function LockedVoucher({
  voucher,
  lock,
  onClose,
}: {
  voucher: Voucher | null;
  lock: string | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const phone = useBreakpoint() === 'mobile';
  const v = voucher;
  const help = v && lock ? lockHelp(v, lock) : null;
  const open = help ? (
    <Button
      variant="outline"
      size="sm"
      label={help.label}
      testID="voucher-lock-open"
      onPress={() => {
        onClose();
        router.push(help.href as Href);
      }}
    />
  ) : null;
  return (
    <FinanceDialog
      open={v !== null}
      onClose={onClose}
      width={640}
      title={v?.voucher_no ?? ''}
      sub={
        v
          ? [VOUCHER_LABEL[v.type], formatDay(v.date), v.reference].filter(Boolean).join(' · ')
          : undefined
      }
      testID="voucher-locked"
      footer={
        <>
          <Button
            variant="outline"
            size={phone ? 'lg' : 'default'}
            label="Close"
            onPress={onClose}
          />
          {phone ? open : null}
        </>
      }
    >
      {help ? <Note text={help.text} action={phone ? undefined : open} /> : null}
      {v?.narration ? <Text className="text-[14px] leading-5">{v.narration}</Text> : null}
      <Card flush>
        <TableHead cols={LINE_COLS} />
        {v?.lines.map((l) => (
          <TableRow
            key={l.id}
            cols={LINE_COLS}
            height={44}
            cells={[
              l.head?.name ?? '–',
              l.debit ? <Amount key="d" value={l.debit} /> : '',
              l.credit ? <Amount key="c" value={l.credit} /> : '',
            ]}
          />
        ))}
        {v ? (
          <TableFoot
            cols={LINE_COLS}
            cells={[
              'Total',
              <Amount key="d" value={sumPaisa(v.lines, (l) => l.debit)} strong />,
              <Amount key="c" value={sumPaisa(v.lines, (l) => l.credit)} strong />,
            ]}
          />
        ) : null}
      </Card>
    </FinanceDialog>
  );
}
