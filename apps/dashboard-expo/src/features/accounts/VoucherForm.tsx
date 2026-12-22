/**
 * New / edit voucher (mockup "Accounts and fees redesign", Vouchers): Income, Expense and Transfer
 * as plain forms, Journal as debit and credit lines. A sentence under the form says what saving
 * does ("৳5,350.00 leaves Cash in hand…"), so there is no separate confirm step. Phones list the
 * lines and edit one at a time in a sheet. An edited voucher that doesn't fit a plain form opens
 * as a journal so nothing is lost.
 * Lines are built in integer paisa (voucher-model.ts), so debit = credit is exact; Save can't be
 * sent twice (the server has no idempotency key for vouchers).
 */
import { voucherFormSchema, type VoucherType } from '@school/shared-schemas';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Pencil, Plus, Trash2 } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Select } from '@/components/ui/Select';
import { Text } from '@/components/ui/Text';
import {
  TYPE_LABELS,
  VOUCHER_ABOUT,
  VOUCHER_LABEL,
  VOUCHER_MODES,
  headOptions,
  type QuickHeadPreset,
} from '@/features/accounts/model';
import { QuickHeadDialog } from '@/features/accounts/QuickHeadDialog';
import {
  blankGrid,
  blankRow,
  buildVoucher,
  gridFromVoucher,
  offBy,
  toSimple,
  voucherSentence,
  type AmountRow,
  type GridRow,
} from '@/features/accounts/voucher-model';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import {
  Amount,
  DangerButton,
  FinanceDialog,
  FormFooter,
  Note,
  TableFoot,
  TableHead,
  TableRow,
  type Col,
} from '@/features/finance/kit';
import { MONEY_KEYS, useAccHeads, useCostCenters, useFinanceKey } from '@/features/finance/queries';
import { MoneyInput } from '@/features/finance/ui';
import { todayYmd } from '@/features/holidays/model';
import { Card } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { voucherBody, type AccHead, type Voucher, type VoucherInput } from '@/lib/api';
import { formatMoney, parseMoneyInput, subPaisa, ZERO } from '@/lib/money/money';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

const LINE_COLS = (label: string): readonly Col[] => [
  { label, w: 38 },
  { label: 'Cost center', w: 26 },
  { label: 'Amount', w: 26, right: true },
  { label: '', w: 10, right: true },
];
const JOURNAL_COLS: readonly Col[] = [
  { label: 'Account', w: 27 },
  { label: 'Debit', w: 17, right: true },
  { label: 'Credit', w: 17, right: true },
  { label: 'Cost center', w: 17 },
  { label: 'Note', w: 15 },
  { label: '', w: 7, right: true },
];
/** Option at the top of an account list that adds a new account. */
const NEW = -1;

const typed = (text: string) => {
  const r = parseMoneyInput(text, { allowZero: true });
  return r.ok ? r.paisa : ZERO;
};

/** Edit needs the heads to pick the right form, so wait for them. */
export function VoucherForm(props: {
  voucher: Voucher | null;
  onClose: () => void;
  /** Phones: the delete button at the end of the form. */
  onDelete?: () => void;
}) {
  const heads = useAccHeads();
  if (props.voucher && !heads.isSuccess) return null;
  return <VoucherEditor {...props} heads={heads.data ?? []} />;
}

/** What each cash/bank account holds today, for the hint under the account picker. */
function useBalances() {
  const { accounts } = useApi();
  const key = useFinanceKey();
  const to = todayYmd();
  const q = useQuery({
    queryKey: key('acc-report', 'trial-balance', { to }),
    queryFn: () => accounts.trialBalance({ to }),
    staleTime: 30_000,
  });
  return (id: number | null) => {
    if (!id || !q.data) return undefined;
    const r = q.data.rows.find((x) => x.head_id === id);
    return `${formatMoney(r ? subPaisa(r.debit, r.credit) : ZERO)} in it now`;
  };
}

function VoucherEditor({
  voucher,
  heads,
  onClose,
  onDelete,
}: {
  voucher: Voucher | null;
  heads: AccHead[];
  onClose: () => void;
  onDelete?: () => void;
}) {
  const { accounts } = useApi();
  const phone = useBreakpoint() === 'mobile';
  const flight = useSingleFlight();
  const centers = useCostCenters();
  const balance = useBalances();
  const [simple] = useState(() => (voucher ? toSimple(voucher, heads) : null));
  const [type, setType] = useState<VoucherType>(voucher?.type ?? 'payment');
  const [date, setDate] = useState(voucher?.date ?? todayYmd());
  const [reference, setReference] = useState(voucher?.reference ?? '');
  const [narration, setNarration] = useState(voucher?.narration ?? '');
  const [cashId, setCashId] = useState<number | null>(simple?.cashId ?? null);
  const [rows, setRows] = useState<AmountRow[]>(simple?.rows ?? [blankRow()]);
  const [transfer, setTransfer] = useState(
    simple?.transfer ?? { from: null, to: null, amount: '' },
  );
  const [grid, setGrid] = useState<GridRow[]>(
    voucher ? gridFromVoucher(voucher) : [blankGrid(), blankGrid()],
  );
  /** Save was pressed with something missing: say what. */
  const [tried, setTried] = useState(false);
  /** Phones: the line open in the sheet. */
  const [line, setLine] = useState<number | null>(null);
  const [quick, setQuick] = useState<
    (QuickHeadPreset & { onCreated: (id: number) => void }) | null
  >(null);

  const useGrid = type === 'journal' || (voucher !== null && !simple);
  const receipt = type === 'receipt';
  // heads already on this voucher stay selectable even if since turned off
  const used = new Set(voucher?.lines.map((l) => l.head_id));
  const gridHeads = heads.filter((h) => h.is_active || used.has(h.id));
  const cashHeads = gridHeads.filter((h) => h.is_cash_bank);
  const rowHeads = gridHeads.filter((h) => h.type === (receipt ? 'income' : 'expense'));
  const usedCenters = new Set(voucher?.lines.map((l) => l.cost_center_id));
  const ccOptions = [
    { value: 0, label: 'None' },
    ...(centers.data ?? [])
      .filter((c) => c.is_active || usedCenters.has(c.id))
      .map((c) => ({ value: c.id, label: c.name })),
  ];
  const nameOf = (id: number | null) => heads.find((h) => h.id === id)?.name ?? '';
  const ccName = (id: number | null) =>
    (id && centers.data?.find((c) => c.id === id)?.name) || 'No cost center';

  const built = buildVoucher({
    type,
    date,
    narration,
    reference,
    useGrid,
    cashId,
    rows,
    transfer,
    grid,
  });
  // the server's own zod schema: belt and braces over the paisa checks above
  const schemaIssue = built.issue
    ? null
    : (() => {
        const r = voucherFormSchema.safeParse(voucherBody(built.input));
        return r.success ? null : (r.error.issues[0]?.message ?? 'Check the voucher');
      })();
  const issue = built.issue ?? schemaIssue;
  const off = useGrid ? offBy(built) : null;
  const sentence = issue ? null : voucherSentence(built, nameOf);

  const save = useAdminMutation({
    mutationFn: (input: VoucherInput) =>
      voucher ? accounts.updateVoucher(voucher.id, input) : accounts.createVoucher(input),
    invalidate: MONEY_KEYS,
    success: voucher ? `Voucher ${voucher.voucher_no} saved.` : 'Voucher saved.',
    failure: 'Failed to save the voucher.',
    onSuccess: onClose,
  });
  const busy = save.isPending;
  const submit = () => {
    if (issue) return setTried(true);
    void flight.run(() => save.mutateAsync(built.input)).catch(() => {});
  };

  const setRow = (i: number, patch: Partial<AmountRow>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setGridRow = (i: number, patch: Partial<GridRow>) =>
    setGrid((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const removeLine = (i: number) => {
    if (useGrid)
      setGrid((g) =>
        g.length <= 2 ? g.map((r, j) => (j === i ? blankGrid() : r)) : g.filter((_, j) => j !== i),
      );
    else setRows((r) => (r.length <= 1 ? [blankRow()] : r.filter((_, j) => j !== i)));
  };

  const headSelect = (
    label: string,
    value: number | null,
    onChange: (v: number | null) => void,
    list: AccHead[],
    preset: QuickHeadPreset,
  ) => (
    <Select
      label={label}
      value={value ?? undefined}
      onChange={(v) =>
        v === NEW ? setQuick({ ...preset, onCreated: (id) => onChange(id) }) : onChange(v)
      }
      placeholder="Pick an account"
      disabled={busy}
      options={[
        {
          value: NEW,
          label: preset.cashBank
            ? '+ New cash or bank account'
            : preset.type
              ? `+ New ${preset.type} account`
              : '+ New account',
        },
        ...(preset.type ? list.map((h) => ({ value: h.id, label: h.name })) : headOptions(list)),
      ]}
    />
  );
  const centerSelect = (value: number | null, onChange: (v: number | null) => void) => (
    <Select
      label="Cost center"
      value={value ?? 0}
      onChange={(v) => onChange(v || null)}
      options={ccOptions}
      disabled={busy}
    />
  );
  const removeBtn = (i: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Remove line ${i + 1}`}
      disabled={busy}
      onPress={() => removeLine(i)}
      className="h-9 w-9 items-center justify-center rounded-[10px] hover:bg-slate-100 active:bg-slate-100"
    >
      <Icon icon={Trash2} size={18} rawColor="#64748b" />
    </Pressable>
  );
  const cell = (key: string, node: React.ReactNode) => (
    <View key={key} className="w-full">
      {node}
    </View>
  );
  const addLine = (
    <View className="flex-row self-start">
      <Button
        variant={phone ? 'ghost' : 'outline'}
        size="sm"
        icon={Plus}
        label="Add line"
        disabled={busy}
        testID="voucher-add-line"
        onPress={() => {
          // Phones open the next empty line in the sheet; wider screens add a row to type in.
          const blank = useGrid
            ? grid.findIndex((r) => !r.head_id && !r.debit && !r.credit)
            : rows.findIndex((r) => !r.head_id && !r.amount);
          if (phone && blank >= 0) return setLine(blank);
          if (phone) setLine(useGrid ? grid.length : rows.length);
          if (useGrid) setGrid((g) => [...g, blankGrid()]);
          else setRows((r) => [...r, blankRow()]);
        }}
      />
    </View>
  );

  const row = cn('gap-4', !phone && 'flex-row items-start');
  const grow = phone ? undefined : 'flex-1';
  const dateField = (
    <Field label="Date" required className={phone ? undefined : 'w-[200px]'}>
      <DateInput label="Date" value={date} onChange={setDate} />
    </Field>
  );
  const referenceField = (label: string, cls = 'w-[220px]') => (
    <Field label={`${label} (optional)`} className={phone ? undefined : cls}>
      <Input
        value={reference}
        onChangeText={setReference}
        maxLength={100}
        accessibilityLabel={label}
        testID="voucher-reference"
      />
    </Field>
  );
  const whatFor = (cls?: string) => (
    <Field label="What for (optional)" className={cls}>
      <Input
        value={narration}
        onChangeText={setNarration}
        maxLength={500}
        accessibilityLabel="What for"
        testID="voucher-what-for"
      />
    </Field>
  );

  /** Phones: one line of the voucher, tapped to edit. */
  const phoneLine = (key: number, title: string, sub: string, value: string) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityLabel={`Edit ${title}`}
      onPress={() => setLine(key)}
      testID="voucher-line"
      className="min-h-14 flex-row items-center gap-3 border-t border-slate-100 px-4 py-2 active:bg-slate-50"
    >
      <View className="min-w-0 flex-1">
        <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-[22px]">
          {title}
        </Text>
        <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
          {sub}
        </Text>
      </View>
      <Amount value={typed(value)} strong className="text-[15px]" />
      <Icon icon={Pencil} size={16} rawColor="#64748b" />
    </Pressable>
  );
  const total = (label: string, v: typeof built.debit, bad: boolean) => (
    <View className="h-10 flex-row items-center px-4">
      <Text className="min-w-0 flex-1 text-[14px] text-slate-700">{label}</Text>
      <Amount value={v} strong className={cn('text-[15px]', bad && 'text-red-700')} />
    </View>
  );

  const offNote = off ? (
    <Note
      tone="error"
      title={off.title}
      text={phone ? 'The two totals must match before you can save.' : off.text}
      testID="voucher-off"
    />
  ) : null;

  let body;
  if (useGrid) {
    body = phone ? (
      <>
        {dateField}
        <Card flush testID="voucher-grid">
          {grid.map((r, i) =>
            r.head_id || r.debit || r.credit
              ? phoneLine(
                  i,
                  nameOf(r.head_id) || 'Pick an account',
                  [
                    r.credit ? 'Credit' : 'Debit',
                    r.cost_center_id ? ccName(r.cost_center_id) : '',
                    r.note,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                  r.credit || r.debit,
                )
              : null,
          )}
          <View className="flex-row border-t border-slate-100 p-2">{addLine}</View>
        </Card>
        <Card flush testID="voucher-balance">
          {total('Debit', built.debit, built.debit < built.credit)}
          <View className="border-t border-slate-100" />
          {total('Credit', built.credit, built.credit < built.debit)}
        </Card>
        {offNote}
        {referenceField('Reference')}
        {whatFor()}
      </>
    ) : (
      <>
        <View className={row}>
          {dateField}
          {referenceField('Reference')}
          {whatFor(grow)}
        </View>
        <Card flush testID="voucher-grid">
          <TableHead cols={JOURNAL_COLS} />
          {grid.map((r, i) => (
            <TableRow
              key={i}
              cols={JOURNAL_COLS}
              height={60}
              cells={[
                cell(
                  'h',
                  headSelect(
                    `Account ${i + 1}`,
                    r.head_id,
                    (v) => setGridRow(i, { head_id: v }),
                    gridHeads,
                    {},
                  ),
                ),
                cell(
                  'd',
                  <MoneyInput
                    label={`Line ${i + 1} debit`}
                    value={r.debit}
                    onChange={(t) => setGridRow(i, t ? { debit: t, credit: '' } : { debit: '' })}
                    testID={`grid-debit-${i}`}
                  />,
                ),
                cell(
                  'c',
                  <MoneyInput
                    label={`Line ${i + 1} credit`}
                    value={r.credit}
                    onChange={(t) => setGridRow(i, t ? { credit: t, debit: '' } : { credit: '' })}
                    testID={`grid-credit-${i}`}
                  />,
                ),
                cell(
                  'cc',
                  centerSelect(r.cost_center_id, (v) => setGridRow(i, { cost_center_id: v })),
                ),
                cell(
                  'n',
                  <Input
                    value={r.note}
                    onChangeText={(t) => setGridRow(i, { note: t })}
                    placeholder="Note"
                    maxLength={255}
                    accessibilityLabel={`Line ${i + 1} note`}
                  />,
                ),
                removeBtn(i),
              ]}
            />
          ))}
          <TableFoot
            testID="voucher-balance"
            cols={JOURNAL_COLS}
            cells={[
              addLine,
              <Amount
                key="d"
                value={built.debit}
                strong
                className={cn(built.debit < built.credit && 'text-red-700')}
              />,
              <Amount
                key="c"
                value={built.credit}
                strong
                className={cn(built.credit < built.debit && 'text-red-700')}
              />,
              '',
              '',
              '',
            ]}
          />
        </Card>
      </>
    );
  } else if (type === 'contra') {
    const pick = (side: 'from' | 'to', label: string) => (
      <Field
        label={label}
        required
        hint={side === 'from' ? balance(transfer.from) : undefined}
        className={grow}
      >
        {headSelect(
          label,
          transfer[side],
          (v) => setTransfer({ ...transfer, [side]: v }),
          cashHeads,
          {
            type: 'asset',
            cashBank: true,
          },
        )}
      </Field>
    );
    body = (
      <>
        <View className={row}>
          {pick('from', 'From')}
          {pick('to', 'To')}
          <Field label="Amount" required className={grow}>
            <MoneyInput
              label="Amount"
              value={transfer.amount}
              onChange={(t) => setTransfer({ ...transfer, amount: t })}
              testID="transfer-amount"
            />
          </Field>
        </View>
        <View className={row}>
          {dateField}
          {referenceField('Slip no.', 'w-[200px]')}
          {whatFor(grow)}
        </View>
      </>
    );
  } else {
    const cols = LINE_COLS(receipt ? 'Received for' : 'Spent on');
    const cash = (
      <Field
        label={receipt ? 'Received in' : 'Paid from'}
        required
        hint={balance(cashId)}
        className={grow}
      >
        {headSelect(receipt ? 'Received in' : 'Paid from', cashId, setCashId, cashHeads, {
          type: 'asset',
          cashBank: true,
        })}
      </Field>
    );
    const kind = receipt ? 'income' : 'expense';
    body = phone ? (
      <>
        {cash}
        {dateField}
        <Card flush testID="voucher-rows">
          <View className="min-h-14 flex-row items-center px-4">
            <Text weight="semibold" className="min-w-0 flex-1 text-[16px] leading-6">
              {cols[0]!.label}
            </Text>
            <Amount value={built.debit} strong className="text-[16px]" />
          </View>
          {rows.map((r, i) =>
            r.head_id || r.amount
              ? phoneLine(
                  i,
                  nameOf(r.head_id) || 'Pick an account',
                  ccName(r.cost_center_id),
                  r.amount,
                )
              : null,
          )}
          <View className="flex-row border-t border-slate-100 p-2">{addLine}</View>
        </Card>
        {referenceField('Bill or cheque no.')}
        {whatFor()}
      </>
    ) : (
      <>
        <View className={row}>
          {cash}
          {dateField}
          {referenceField('Bill or cheque no.')}
        </View>
        <Card flush testID="voucher-rows">
          <TableHead cols={cols} />
          {rows.map((r, i) => (
            <TableRow
              key={i}
              cols={cols}
              height={60}
              cells={[
                cell(
                  'h',
                  headSelect(
                    `${cols[0]!.label} ${i + 1}`,
                    r.head_id,
                    (v) => setRow(i, { head_id: v }),
                    rowHeads,
                    { type: kind },
                  ),
                ),
                cell(
                  'cc',
                  centerSelect(r.cost_center_id, (v) => setRow(i, { cost_center_id: v })),
                ),
                cell(
                  'a',
                  <MoneyInput
                    label={`Line ${i + 1} amount`}
                    value={r.amount}
                    onChange={(t) => setRow(i, { amount: t })}
                    testID={`row-amount-${i}`}
                  />,
                ),
                removeBtn(i),
              ]}
            />
          ))}
          <TableFoot
            cols={cols}
            cells={[
              addLine,
              <Text key="t" weight="bold" className="w-full text-right text-[14px]">
                Total
              </Text>,
              <Amount key="v" value={built.debit} strong className="text-[16px]" />,
              '',
            ]}
          />
        </Card>
        {whatFor()}
      </>
    );
  }

  const about = phone && type === 'journal' ? 'corrections and other entries' : VOUCHER_ABOUT[type];
  const editingRow = line === null ? undefined : rows[line];
  const editingGrid = line === null ? undefined : grid[line];
  const lineSide = editingGrid?.credit ? 'credit' : 'debit';

  return (
    <FinanceDialog
      open
      onClose={onClose}
      busy={busy}
      phoneFull
      width={useGrid ? 1000 : 860}
      title={voucher ? `Edit ${voucher.voucher_no}` : 'New voucher'}
      sub={
        phone ? `${about[0]!.toUpperCase()}${about.slice(1)}` : `${VOUCHER_LABEL[type]}: ${about}`
      }
      testID="voucher-form"
      footer={
        <FormFooter
          label={voucher ? 'Save changes' : 'Save voucher'}
          busy={busy}
          disabled={!!off}
          onSubmit={submit}
          onCancel={phone ? undefined : onClose}
          testID="voucher-save"
        >
          {phone && sentence ? (
            <Text className="text-center text-[13px] leading-[18px] text-slate-500">
              {sentence.split(/\. (?=Spending on |Income )/)[0]}
            </Text>
          ) : null}
        </FormFooter>
      }
    >
      {voucher ? null : (
        <SegmentedControl<VoucherType>
          accessibilityLabel="Kind of voucher"
          fill={phone}
          value={type}
          onChange={(t) => {
            setType(t);
            setTried(false);
            // A row keeps its account only if the new kind lists it (income ↔ expense), so an
            // income head can never be saved on the debit side of a payment.
            const fits = t === 'receipt' ? 'income' : 'expense';
            setRows((rs) =>
              rs.map((r) =>
                heads.find((h) => h.id === r.head_id)?.type === fits ? r : { ...r, head_id: null },
              ),
            );
          }}
          segments={VOUCHER_MODES.map((m) => ({
            value: m.type,
            label: m.label,
            testID: `mode-${m.type}`,
          }))}
        />
      )}
      {body}
      {offNote && !phone ? (
        offNote
      ) : tried && issue && !off ? (
        <Note tone="error" text={`${issue}.`} testID="voucher-issue" />
      ) : sentence && !phone ? (
        <Note text={sentence} testID="voucher-sentence" />
      ) : null}
      {phone && voucher && onDelete ? (
        <DangerButton icon={Trash2} label="Delete voucher" onPress={onDelete} disabled={busy} />
      ) : null}

      <FinanceDialog
        open={line !== null && phone}
        onClose={() => setLine(null)}
        title={useGrid ? 'Journal line' : receipt ? 'Received for' : 'Spent on'}
        testID="voucher-line-sheet"
        footer={
          <FormFooter
            label="Done"
            onSubmit={() => setLine(null)}
            onCancel={() => {
              if (line !== null) removeLine(line);
              setLine(null);
            }}
            cancelLabel="Remove line"
            testID="voucher-line-done"
          />
        }
      >
        {line === null ? null : useGrid && editingGrid ? (
          <>
            <Field label="Account" required>
              {headSelect(
                'Account',
                editingGrid.head_id,
                (v) => setGridRow(line, { head_id: v }),
                gridHeads,
                {},
              )}
            </Field>
            <PhoneSide
              key={line}
              side={lineSide}
              value={editingGrid.credit || editingGrid.debit}
              onChange={(side, t) =>
                setGridRow(
                  line,
                  side === 'debit' ? { debit: t, credit: '' } : { credit: t, debit: '' },
                )
              }
            />
            <Field label="Cost center">
              {centerSelect(editingGrid.cost_center_id, (v) =>
                setGridRow(line, { cost_center_id: v }),
              )}
            </Field>
            <Field label="Note (optional)">
              <Input
                value={editingGrid.note}
                onChangeText={(t) => setGridRow(line, { note: t })}
                maxLength={255}
                accessibilityLabel="Note"
              />
            </Field>
          </>
        ) : editingRow ? (
          <>
            <Field label="Account" required>
              {headSelect(
                TYPE_LABELS[receipt ? 'income' : 'expense'],
                editingRow.head_id,
                (v) => setRow(line, { head_id: v }),
                rowHeads,
                { type: receipt ? 'income' : 'expense' },
              )}
            </Field>
            <Field label="Amount" required>
              <MoneyInput
                label="Amount"
                value={editingRow.amount}
                onChange={(t) => setRow(line, { amount: t })}
                testID={`row-amount-${line}`}
              />
            </Field>
            <Field label="Cost center">
              {centerSelect(editingRow.cost_center_id, (v) => setRow(line, { cost_center_id: v }))}
            </Field>
          </>
        ) : null}
      </FinanceDialog>

      {quick ? (
        <QuickHeadDialog
          preset={quick}
          onCreated={quick.onCreated}
          onClose={() => setQuick(null)}
        />
      ) : null}
    </FinanceDialog>
  );
}

/** Debit or credit, then the amount. The side is kept here so it can be picked before typing. */
function PhoneSide({
  side: initial,
  value,
  onChange,
}: {
  side: 'debit' | 'credit';
  value: string;
  onChange: (side: 'debit' | 'credit', text: string) => void;
}) {
  const [side, setSide] = useState(initial);
  return (
    <>
      <SegmentedControl<'debit' | 'credit'>
        fill
        accessibilityLabel="Side"
        value={side}
        onChange={(s) => {
          setSide(s);
          onChange(s, value);
        }}
        segments={[
          { value: 'debit', label: 'Debit', testID: 'side-debit' },
          { value: 'credit', label: 'Credit', testID: 'side-credit' },
        ]}
      />
      <Field label="Amount" required>
        <MoneyInput
          label="Amount"
          value={value}
          onChange={(t) => onChange(side, t)}
          testID="grid-amount"
        />
      </Field>
    </>
  );
}
