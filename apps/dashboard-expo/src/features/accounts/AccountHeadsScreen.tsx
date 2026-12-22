/**
 * Account Heads (mockup "Accounts and fees redesign", Account heads): one card per type with its
 * meaning in plain words, income and expenses side by side. The two heads the books keep up by
 * themselves show a lock. A school with none yet can start from a usual list. Changing a starting
 * balance shows what it does to Opening Balance Equity before it is saved.
 * Live data: GET/POST/PATCH/DELETE /api/acc-heads (admin, this school).
 */
import type { AccHeadType } from '@school/shared-schemas';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DateInput } from '@/components/ui/DateInput';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Landmark,
  Lock,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { RowMenu } from '@/components/ui/RowMenu';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/states';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import {
  ACC_TYPES,
  TYPE_LABELS,
  TYPE_MEANING,
  accHeadInput,
  canHaveOpening,
  defaultOpeningDate,
  groupByType,
  isSystemHead,
  openingChange,
  openingChanged,
  typeOptions,
  type AccHeadForm,
} from '@/features/accounts/model';
import { StarterDialog } from '@/features/accounts/StarterDialog';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { useSingleFlight } from '@/features/admin/useSingleFlight';
import {
  Amount,
  DangerButton,
  FinanceDialog,
  FinancePage,
  FormFooter,
  ListRow,
  MENU_BUTTON,
  TableHead,
  TableRow,
  type Col,
} from '@/features/finance/kit';
import { MONEY_KEYS, useAccHeads } from '@/features/finance/queries';
import { MoneyInput } from '@/features/finance/ui';
import { formatDay } from '@/features/holidays/model';
import { Card, Pill, StateMessage } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { AccHead, AccHeadInput } from '@/lib/api';
import { moneyText, ZERO } from '@/lib/money/money';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

const EMPTY: AccHeadForm = {
  name: '',
  code: '',
  type: 'expense',
  parent_id: null,
  is_cash_bank: false,
  bank_name: '',
  account_no: '',
  is_active: true,
  opening_balance: '',
  opening_date: '',
};

const COLS: readonly Col[] = [
  { label: 'Name', w: 44 },
  { label: '', w: 26 },
  { label: 'Opening balance', w: 22, right: true },
  { label: '', w: 8, right: true },
];
/** Income and expenses start every year at zero, so they have no balance column. */
const NAME_COLS: readonly Col[] = [
  { label: 'Name', w: 84 },
  { label: '', w: 16, right: true },
];
const CHANGE_COLS: readonly Col[] = [
  { label: '', w: 46 },
  { label: 'Now', w: 27, right: true },
  { label: 'After', w: 27, right: true },
];

type Rows = { head: AccHead; depth: number }[];

export function AccountHeadsScreen() {
  const { accounts } = useApi();
  const phone = useBreakpoint() === 'mobile';
  const flight = useSingleFlight();
  const q = useAccHeads();
  const heads = q.data ?? [];
  const [open, setOpen] = useState(false);
  const [starter, setStarter] = useState(false);
  const [more, setMore] = useState(false);
  const [editing, setEditing] = useState<AccHead | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AccHead | null>(null);
  const [pending, setPending] = useState<AccHeadInput | null>(null);
  const { control, handleSubmit, reset, watch, setError } = useForm<AccHeadForm>({
    defaultValues: EMPTY,
  });
  const type = watch('type');
  const isCashBank = watch('is_cash_bank');
  const parentOptions = heads.filter((h) => h.type === type && h.id !== editing?.id);
  const openingDate = heads.find((h) => h.opening_date)?.opening_date ?? defaultOpeningDate();
  const first = heads.every((h) => h.type === 'equity');

  const save = useAdminMutation({
    mutationFn: async (input: AccHeadInput) => {
      if (editing) await accounts.updateHead(editing.id, input);
      else await accounts.createHead(input);
    },
    invalidate: MONEY_KEYS,
    success: () => (editing ? 'Account saved.' : 'Account added.'),
    failure: editing ? 'Failed to save the account.' : 'Failed to add the account.',
    onSuccess: () => {
      setPending(null);
      setOpen(false);
    },
  });
  const remove = useAdminMutation({
    mutationFn: (id: number) => accounts.deleteHead(id),
    invalidate: [['acc-heads']],
    success: 'Account deleted.',
    failure: 'Failed to delete the account.',
    onSuccess: () => {
      setDeleteTarget(null);
      setOpen(false);
    },
  });

  const openForm = (h: AccHead | null, preset?: AccHeadType) => {
    setEditing(h);
    setMore(!!h && (h.parent_id !== null || !h.is_active));
    reset(
      h
        ? {
            name: h.name,
            code: h.code ?? '',
            type: h.type,
            parent_id: h.parent_id,
            is_cash_bank: h.is_cash_bank,
            bank_name: h.bank_name ?? '',
            account_no: h.account_no ?? '',
            is_active: h.is_active,
            opening_balance: moneyText(h.opening_balance),
            opening_date: openingDate,
          }
        : { ...EMPTY, type: preset ?? EMPTY.type, opening_date: openingDate },
    );
    setOpen(true);
  };
  const send = (input: AccHeadInput) =>
    void flight.run(() => save.mutateAsync(input)).catch(() => {});
  const submit = handleSubmit((f) => {
    const r = accHeadInput(f, editing, heads);
    if (!r.ok) return setError(r.field, { message: r.error });
    if (editing && openingChanged(editing, r.input)) setPending(r.input);
    else send(r.input);
  });

  const groups = groupByType(heads);
  const rowsOf = (t: AccHeadType): Rows => groups.find((g) => g.type === t)?.rows ?? [];

  const lead = (h: AccHead) =>
    isSystemHead(h) ? (
      <View accessibilityLabel={`${h.name} is worked out for you`}>
        <Icon icon={Lock} size={16} rawColor="#94a3b8" />
      </View>
    ) : (
      <RowMenu
        title={h.name}
        buttonClassName={MENU_BUTTON}
        items={[
          { icon: Pencil, label: 'Edit', onPress: () => openForm(h) },
          {
            icon: Trash2,
            label: 'Delete account',
            destructive: true,
            onPress: () => setDeleteTarget(h),
          },
        ]}
      />
    );
  const name = (h: AccHead, depth: number) => (
    <View
      className="min-w-0 max-w-full flex-row items-center gap-2"
      style={{ paddingLeft: depth * 20 }}
    >
      <Text
        weight="semibold"
        numberOfLines={1}
        className={cn('shrink text-[14px] leading-5', !h.is_active && 'text-slate-500')}
      >
        {h.name}
      </Text>
      {h.is_active ? null : <Pill label="Off" tone="grey" />}
    </View>
  );
  const grey = (s: string) => (
    <Text numberOfLines={1} className="shrink text-[13px] leading-5 text-slate-500">
      {s}
    </Text>
  );
  const kind = (h: AccHead) => {
    if (isSystemHead(h)) return grey('Worked out for you');
    const rest = [h.bank_name, h.account_no, h.code].filter(Boolean).join(' · ');
    if (!h.is_cash_bank) return h.code ? grey(h.code) : '';
    return (
      <View className="min-w-0 max-w-full flex-row items-center gap-2">
        <Pill label={h.bank_name || h.account_no ? 'Bank' : 'Cash'} tone="blue" />
        {rest ? grey(rest) : null}
      </View>
    );
  };

  const table = (t: AccHeadType, className?: string) => {
    const rows = rowsOf(t);
    const cols = canHaveOpening(t, null) ? COLS : NAME_COLS;
    return (
      <Card flush className={className} testID={`acc-heads-${t}`} key={t}>
        <View className="min-h-16 flex-row items-center gap-3 border-b border-slate-100 px-5 py-3">
          <View className="min-w-0 flex-1">
            <View className="flex-row items-center gap-2">
              <Text weight="semibold" accessibilityRole="header" className="text-[16px] leading-6">
                {TYPE_LABELS[t]}
              </Text>
              <Text className="text-[14px] text-slate-500">{rows.length}</Text>
            </View>
            <Text className="text-[13px] leading-[18px] text-slate-500">
              {TYPE_MEANING[t].what}
            </Text>
          </View>
          <Button
            variant="ghost"
            icon={Plus}
            label="Add"
            accessibilityLabel={`Add to ${TYPE_LABELS[t]}`}
            onPress={() => openForm(null, t)}
          />
        </View>
        {rows.length === 0 ? (
          <Text className="px-5 py-4 text-[14px] text-slate-500">None yet.</Text>
        ) : null}
        {rows.map(({ head: h, depth }, i) => (
          <TableRow
            key={h.id}
            testID="acc-heads-row"
            first={i === 0}
            height={48}
            cols={cols}
            onPress={isSystemHead(h) ? undefined : () => openForm(h)}
            cells={
              cols === COLS
                ? [
                    name(h, depth),
                    kind(h),
                    h.opening_balance && !isSystemHead(h) ? (
                      <Amount value={h.opening_balance} />
                    ) : (
                      ''
                    ),
                    lead(h),
                  ]
                : [name(h, depth), lead(h)]
            }
          />
        ))}
      </Card>
    );
  };

  const list = (t: AccHeadType) => (
    <View key={t} className="gap-3" testID={`acc-heads-${t}`}>
      <View className="flex-row items-center gap-2 px-1">
        <View className="min-w-0 flex-1">
          <Text weight="bold" accessibilityRole="header" className="text-[15px] leading-5">
            {TYPE_LABELS[t]}
          </Text>
          <Text className="text-[13px] leading-[18px] text-slate-500">{TYPE_MEANING[t].what}</Text>
        </View>
        <Button
          variant="ghost"
          size="sm"
          icon={Plus}
          label="Add"
          accessibilityLabel={`Add to ${TYPE_LABELS[t]}`}
          onPress={() => openForm(null, t)}
        />
      </View>
      {rowsOf(t).length ? (
        <Card flush>
          {rowsOf(t).map(({ head: h, depth }, i) => {
            const system = isSystemHead(h);
            return (
              <ListRow
                key={h.id}
                testID="acc-heads-row"
                first={i === 0}
                compact
                indent={depth}
                title={h.name}
                sub={
                  system
                    ? 'Worked out for you'
                    : [
                        h.is_cash_bank ? (h.bank_name || h.account_no ? 'Bank' : 'Cash') : null,
                        h.bank_name,
                        h.code,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                }
                right={
                  system ? (
                    <Icon icon={Lock} size={16} rawColor="#94a3b8" />
                  ) : !h.is_active ? (
                    <Pill label="Off" tone="grey" />
                  ) : h.opening_balance ? (
                    <Amount value={h.opening_balance} className="text-[15px]" />
                  ) : (
                    <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
                  )
                }
                onPress={system ? undefined : () => openForm(h)}
              />
            );
          })}
        </Card>
      ) : (
        <Text className="px-1 text-[14px] text-slate-500">None yet.</Text>
      )}
    </View>
  );

  const change = editing && pending ? pending.opening_balance : undefined;
  const cash = type === 'asset' && isCashBank;
  const pair = cn('gap-4', !phone && 'flex-row');
  const half = phone ? undefined : 'flex-1';

  return (
    <FinancePage
      title="Account heads"
      description={
        q.isSuccess && !first
          ? `The names money is recorded under. ${heads.filter((h) => h.is_active).length} in use.`
          : 'The names money is recorded under, like Cash in hand or Electricity.'
      }
      actions={
        q.isSuccess && first ? null : (
          <Button
            icon={Plus}
            label="Add account"
            onPress={() => openForm(null)}
            testID="add-acc-head"
          />
        )
      }
      fab={
        q.isSuccess && !first
          ? { label: 'Add account', onPress: () => openForm(null), testID: 'add-acc-head' }
          : undefined
      }
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      {q.isError && !q.data ? (
        <Card>
          <StateMessage
            icon={TriangleAlert}
            tone="red"
            title="Couldn't load the accounts"
            text={q.error.message}
            action={<Button label="Try again" onPress={() => void q.refetch()} />}
          />
        </Card>
      ) : q.isPending ? (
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
      ) : first ? (
        <>
          <Card>
            <StateMessage
              icon={Landmark}
              title="Start with a usual school list"
              text="Cash, bank, salaries, electricity and more, ready to use. You tick what fits and can rename or delete any of it."
              action={
                <View className={cn('gap-2', !phone && 'flex-row')}>
                  <Button
                    label="See the list"
                    onPress={() => setStarter(true)}
                    testID="starter-open"
                  />
                  <Button
                    variant="outline"
                    icon={Plus}
                    label="Add one by one"
                    onPress={() => openForm(null)}
                    testID="add-acc-head"
                  />
                </View>
              }
            />
          </Card>
          <Card flush title="What the five types mean">
            {ACC_TYPES.map((t, i) => (
              <View
                key={t}
                className={cn(
                  'min-h-12 px-5 py-2.5',
                  !phone && 'flex-row items-center gap-4',
                  i > 0 && 'border-t border-slate-100',
                )}
              >
                <Text
                  weight="semibold"
                  className={cn('text-[14px] leading-5', !phone && 'w-[160px]')}
                >
                  {TYPE_LABELS[t]}
                </Text>
                <Text className={cn('text-[14px] leading-5 text-slate-700', !phone && 'w-[220px]')}>
                  {TYPE_MEANING[t].what}
                </Text>
                <Text
                  className={cn('text-[14px] leading-5 text-slate-500', !phone && 'min-w-0 flex-1')}
                >
                  {TYPE_MEANING[t].example}
                </Text>
              </View>
            ))}
          </Card>
        </>
      ) : phone ? (
        ACC_TYPES.map(list)
      ) : (
        <>
          {table('asset')}
          <View className="flex-row items-start gap-6">
            {table('income', 'min-w-0 flex-1')}
            {table('expense', 'min-w-0 flex-1')}
          </View>
          {table('liability')}
          {table('equity')}
        </>
      )}

      <StarterDialog open={starter} heads={heads} onClose={() => setStarter(false)} />

      <FinanceDialog
        open={open && pending === null && deleteTarget === null}
        onClose={() => setOpen(false)}
        busy={save.isPending}
        width={600}
        phoneFull
        title={editing ? 'Edit account' : 'Add account'}
        sub={phone ? 'Accounts' : undefined}
        testID="acc-head-form"
        footer={
          <FormFooter
            label={editing ? 'Save changes' : 'Add account'}
            busy={save.isPending}
            onSubmit={() => void submit()}
            onCancel={phone ? undefined : () => setOpen(false)}
            testID="acc-head-submit"
          />
        }
      >
        <Controller
          control={control}
          name="name"
          render={({ field, fieldState }) => (
            <Field label="Name" required error={fieldState.error?.message}>
              <Input
                value={field.value}
                onChangeText={field.onChange}
                invalid={!!fieldState.error}
                placeholder="Electricity"
                maxLength={100}
                accessibilityLabel="Name"
                testID="acc-head-name"
              />
            </Field>
          )}
        />
        <View className={pair}>
          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <Field label="Type" required className={half}>
                <Select
                  label="Type"
                  value={field.value}
                  onChange={field.onChange}
                  options={typeOptions}
                  testID="acc-head-type"
                />
              </Field>
            )}
          />
          {phone && !more ? null : (
            <Controller
              control={control}
              name="code"
              render={({ field }) => (
                <Field label="Code (optional)" className={phone ? undefined : 'w-[140px]'}>
                  <Input
                    value={field.value}
                    onChangeText={field.onChange}
                    placeholder="Like 1020"
                    maxLength={20}
                    accessibilityLabel="Code"
                  />
                </Field>
              )}
            />
          )}
        </View>
        {type === 'asset' ? (
          <Controller
            control={control}
            name="is_cash_bank"
            render={({ field }) => (
              <Switch
                value={field.value}
                onChange={field.onChange}
                label={phone ? 'Cash or bank account' : 'This is a cash or bank account'}
                description={
                  phone
                    ? 'Money can go in and out of it.'
                    : 'Money can be received into it and paid from it.'
                }
                testID="acc-head-cash"
              />
            )}
          />
        ) : null}
        {cash ? (
          <View className={pair}>
            <Controller
              control={control}
              name="bank_name"
              render={({ field }) => (
                <Field label="Bank name" hint="Leave empty for cash" className={half}>
                  <Input
                    value={field.value}
                    onChangeText={field.onChange}
                    placeholder="Sonali Bank PLC"
                    maxLength={150}
                    accessibilityLabel="Bank name"
                  />
                </Field>
              )}
            />
            <Controller
              control={control}
              name="account_no"
              render={({ field }) => (
                <Field label="Account number (optional)" className={half}>
                  <Input
                    value={field.value}
                    onChangeText={field.onChange}
                    maxLength={50}
                    accessibilityLabel="Account number"
                  />
                </Field>
              )}
            />
          </View>
        ) : null}
        {canHaveOpening(type, editing) ? (
          <View className={pair}>
            <Controller
              control={control}
              name="opening_balance"
              render={({ field, fieldState }) => (
                <Field
                  label="Balance when you started (optional)"
                  error={fieldState.error?.message}
                  className={half}
                >
                  <MoneyInput
                    value={field.value}
                    onChange={field.onChange}
                    label="Balance when you started"
                    allowNegative
                    invalid={!!fieldState.error}
                    testID="opening-balance"
                  />
                </Field>
              )}
            />
            <Controller
              control={control}
              name="opening_date"
              render={({ field, fieldState }) => (
                <Field
                  label="As of"
                  error={fieldState.error?.message}
                  hint="One date for all accounts"
                  className={half}
                >
                  <DateInput
                    label="As of"
                    value={field.value}
                    onChange={field.onChange}
                    invalid={!!fieldState.error}
                  />
                </Field>
              )}
            />
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: more }}
          onPress={() => setMore(!more)}
          className="h-8 flex-row items-center gap-1 self-start"
          testID="acc-head-more"
        >
          <Text weight="semibold" className="text-[14px] text-slate-700">
            {phone ? 'More: code, parent account, turn off' : 'More: parent account, turn off'}
          </Text>
          <Icon icon={more ? ChevronUp : ChevronDown} size={16} rawColor="#64748b" />
        </Pressable>
        {more ? (
          <>
            <Controller
              control={control}
              name="parent_id"
              render={({ field }) => (
                <Field
                  label="Parent account"
                  hint="Put it under a bigger one, like Teacher salaries under Salaries."
                >
                  <Select
                    label="Parent account"
                    value={field.value ?? 0}
                    onChange={(v) => field.onChange(v || null)}
                    options={[
                      { value: 0, label: 'None' },
                      ...parentOptions.map((p) => ({ value: p.id, label: p.name })),
                    ]}
                  />
                </Field>
              )}
            />
            <Controller
              control={control}
              name="is_active"
              render={({ field }) => (
                <Switch
                  value={field.value}
                  onChange={field.onChange}
                  label="In use"
                  description="Turn off to hide it from new vouchers. Old entries stay."
                />
              )}
            />
          </>
        ) : null}
        {phone && editing ? (
          <DangerButton
            icon={Trash2}
            label="Delete account"
            onPress={() => setDeleteTarget(editing)}
          />
        ) : null}
      </FinanceDialog>

      <FinanceDialog
        open={change !== undefined}
        onClose={() => setPending(null)}
        busy={save.isPending}
        title="Change the starting balance?"
        testID="opening-confirm"
        footer={
          <FormFooter
            label="Change balance"
            busy={save.isPending}
            onSubmit={() => pending && send(pending)}
            onCancel={() => setPending(null)}
            testID="opening-confirm-save"
          />
        }
      >
        <Card flush>
          <TableHead cols={CHANGE_COLS} />
          {editing
            ? openingChange(heads, editing, change ?? ZERO).map((r, i) => (
                <TableRow
                  key={r.name}
                  cols={CHANGE_COLS}
                  height={48}
                  cells={[
                    <Text
                      key="n"
                      weight={i === 0 ? 'semibold' : 'regular'}
                      className="text-[14px] leading-5"
                    >
                      {r.name}
                    </Text>,
                    <Amount key="now" value={r.now} muted />,
                    <Amount key="after" value={r.after} strong />,
                  ]}
                />
              ))
            : null}
        </Card>
        <Text className="text-[14px] leading-5 text-slate-700">
          {`Opening Balance Equity moves by the same amount, so the books stay balanced. Every report from ${formatDay(pending?.opening_date ?? openingDate)} changes.`}
        </Text>
      </FinanceDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Delete ${deleteTarget?.name ?? 'this account'}?`}
        message="An account used in vouchers can't be deleted. Turn it off instead, and its old entries stay."
        confirmLabel={remove.isPending ? 'Deleting…' : 'Delete account'}
        busy={remove.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
      />
    </FinancePage>
  );
}
