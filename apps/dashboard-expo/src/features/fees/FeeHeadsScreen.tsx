/**
 * Fee Heads (mockup "Accounts and fees redesign", Fee heads): what the school charges for, in the
 * order it shows when collecting. The form says in plain words where the money goes ("Money goes
 * to": one fixed account, or picked when collecting) and what it counts as ("Counted as income
 * in"; a new fee gets its own income account). Phones edit on a full screen.
 * Live data: GET/POST/PATCH/DELETE /api/fee-heads, GET /api/acc-heads.
 */
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { ChevronRight, Pencil, Plus, Tag, Trash2, TriangleAlert } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { RowMenu } from '@/components/ui/RowMenu';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/states';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import { frequencyLabel } from '@/features/fees/model';
import {
  DangerButton,
  FinanceDialog,
  FinancePage,
  ListRow,
  MENU_BUTTON,
  TableHead,
  TableRow,
  type Col,
} from '@/features/finance/kit';
import { useAccHeads, useFeeHeads } from '@/features/finance/queries';
import { Card, Pill, StateMessage } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { FeeFrequency, FeeHead, FeeHeadInput } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

interface Form {
  name: string;
  frequency: FeeFrequency;
  income_head_id: number;
  deposit_head_id: number;
  is_waivable: boolean;
  sort_order: string;
  is_active: boolean;
}
const EMPTY: Form = {
  name: '',
  frequency: 'monthly',
  income_head_id: 0,
  deposit_head_id: 0,
  is_waivable: true,
  sort_order: '1',
  is_active: true,
};
const PICKED = 'Picked when collecting';

const COLS: readonly Col[] = [
  { label: 'Fee', w: 22 },
  { label: 'Charged', w: 15 },
  { label: 'Money goes to', w: 22 },
  { label: 'Counted as', w: 18 },
  { label: 'Waivers', w: 14 },
  { label: '', w: 9, right: true },
];

export function FeeHeadsScreen() {
  const { fees } = useApi();
  const phone = useBreakpoint() === 'mobile';
  const q = useFeeHeads();
  const acc = useAccHeads();
  const incomeHeads = (acc.data ?? []).filter((h) => h.type === 'income' && h.is_active);
  const cashBank = (acc.data ?? []).filter((h) => h.is_cash_bank && h.is_active);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FeeHead | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FeeHead | null>(null);
  const { control, handleSubmit, reset, watch, setError } = useForm<Form>({ defaultValues: EMPTY });
  const name = watch('name');
  const heads = [...(q.data ?? [])].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
  );

  const save = useAdminMutation({
    mutationFn: (v: { id: number | null; input: FeeHeadInput }) =>
      v.id ? fees.updateHead(v.id, v.input) : fees.createHead(v.input),
    invalidate: [['fee-heads'], ['acc-heads'], ['fee-statement'], ['fee-structure']],
    success: () => (editing ? 'Fee saved.' : 'Fee added.'),
    failure: editing ? 'Failed to save the fee.' : 'Failed to add the fee.',
    onSuccess: () => setOpen(false),
  });
  const remove = useAdminMutation({
    mutationFn: (id: number) => fees.deleteHead(id),
    invalidate: [['fee-heads'], ['fee-structure']],
    success: 'Fee deleted.',
    failure: 'Failed to delete the fee.',
    onSuccess: () => {
      setDeleteTarget(null);
      setOpen(false);
    },
  });

  const openForm = (h: FeeHead | null) => {
    setEditing(h);
    reset(
      h
        ? {
            name: h.name,
            frequency: h.frequency,
            income_head_id: h.income_head_id,
            deposit_head_id: h.deposit_head_id ?? 0,
            is_waivable: h.is_waivable,
            sort_order: String(h.sort_order),
            is_active: h.is_active,
          }
        : { ...EMPTY, sort_order: String(Math.max(0, ...heads.map((x) => x.sort_order)) + 1) },
    );
    setOpen(true);
  };

  const submit = handleSubmit((f) => {
    if (!f.name.trim()) return setError('name', { message: 'Type a name' });
    if (editing && !f.income_head_id)
      return setError('income_head_id', { message: 'Pick an income account' });
    const order = /^\d{1,6}$/.test(f.sort_order.trim()) ? Number(f.sort_order) : NaN;
    if (Number.isNaN(order)) return setError('sort_order', { message: 'Use a whole number' });
    save.mutate({
      id: editing?.id ?? null,
      input: {
        name: f.name,
        frequency: f.frequency,
        ...(f.income_head_id ? { income_head_id: f.income_head_id } : {}),
        deposit_head_id: f.deposit_head_id || null,
        is_waivable: f.is_waivable,
        sort_order: order,
        is_active: f.is_active,
      },
    });
  });

  const add = <Button icon={Plus} label="Add fee" onPress={() => openForm(null)} />;
  const muted = (s: string) => (
    <Text numberOfLines={1} className="text-[14px] leading-5 text-slate-500">
      {s}
    </Text>
  );

  return (
    <FinancePage
      title="Fee heads"
      description="What the school charges students for."
      actions={
        <Button icon={Plus} label="Add fee" onPress={() => openForm(null)} testID="add-fee-head" />
      }
      fab={
        heads.length
          ? { label: 'Add fee', onPress: () => openForm(null), testID: 'add-fee-head' }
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
            title="Couldn't load the fees"
            text={q.error.message}
            action={<Button label="Try again" onPress={() => void q.refetch()} />}
          />
        </Card>
      ) : q.isPending ? (
        <Card flush>
          {[0, 1, 2, 3, 4].map((i) => (
            <View
              key={i}
              className={cn('h-14 justify-center px-5', i > 0 && 'border-t border-slate-100')}
            >
              <Skeleton height={18} />
            </View>
          ))}
        </Card>
      ) : heads.length === 0 ? (
        <Card>
          <StateMessage
            icon={Tag}
            title="No fees yet"
            text="Add each thing you charge for, like Tuition Fee or Exam Fee. You set the amounts for each class after this."
            action={add}
          />
        </Card>
      ) : phone ? (
        <Card flush testID="fee-heads">
          {heads.map((h, i) => (
            <ListRow
              key={h.id}
              first={i === 0}
              title={h.name}
              sub={`${frequencyLabel(h.frequency)} · ${h.deposit_head?.name ?? PICKED}`}
              right={
                h.is_active ? (
                  <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" />
                ) : (
                  <Pill label="Off" tone="grey" />
                )
              }
              onPress={() => openForm(h)}
            />
          ))}
        </Card>
      ) : (
        <Card flush testID="fee-heads">
          <TableHead cols={COLS} />
          {heads.map((h) => (
            <TableRow
              key={h.id}
              testID="fee-heads-row"
              cols={COLS}
              onPress={() => openForm(h)}
              cells={[
                <View key="n" className="min-w-0 max-w-full flex-row items-center gap-2">
                  <Text
                    weight="semibold"
                    numberOfLines={1}
                    className={cn('shrink text-[14px] leading-5', !h.is_active && 'text-slate-500')}
                  >
                    {h.name}
                  </Text>
                  {h.is_active ? null : <Pill label="Off" tone="grey" />}
                </View>,
                frequencyLabel(h.frequency),
                h.deposit_head?.name ?? muted(PICKED),
                h.income_head?.name ?? '–',
                h.is_waivable ? 'Allowed' : muted('Not allowed'),
                <RowMenu
                  key="m"
                  title={h.name}
                  buttonClassName={MENU_BUTTON}
                  items={[
                    { icon: Pencil, label: 'Edit', onPress: () => openForm(h) },
                    {
                      icon: Trash2,
                      label: 'Delete fee',
                      destructive: true,
                      onPress: () => setDeleteTarget(h),
                    },
                  ]}
                />,
              ]}
            />
          ))}
          <Text className="border-t border-slate-100 px-5 py-3.5 text-[13px] leading-[18px] text-slate-500">
            Fees show in this order when collecting. Change the order inside each fee.
          </Text>
        </Card>
      )}

      <FinanceDialog
        open={open && deleteTarget === null}
        onClose={() => setOpen(false)}
        busy={save.isPending}
        phoneFull
        title={editing ? 'Edit fee' : 'Add fee'}
        sub={phone ? 'Fees' : undefined}
        testID="fee-head-form"
        footer={
          <>
            {phone ? null : (
              <Button
                variant="outline"
                label="Cancel"
                onPress={() => setOpen(false)}
                disabled={save.isPending}
              />
            )}
            <Button
              size={phone ? 'lg' : 'default'}
              label={save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Add fee'}
              onPress={() => void submit()}
              disabled={save.isPending}
              testID="fee-head-submit"
            />
          </>
        }
      >
        <View className={cn('gap-4', !phone && 'flex-row')}>
          <Controller
            control={control}
            name="name"
            render={({ field, fieldState }) => (
              <Field
                label="Name"
                required
                error={fieldState.error?.message}
                className={phone ? undefined : 'flex-1'}
              >
                <Input
                  value={field.value}
                  onChangeText={field.onChange}
                  invalid={!!fieldState.error}
                  placeholder="Tuition Fee"
                  maxLength={100}
                  accessibilityLabel="Name"
                  testID="fee-head-name"
                />
              </Field>
            )}
          />
          <Controller
            control={control}
            name="sort_order"
            render={({ field, fieldState }) => (
              <Field
                label="Order on the list"
                error={fieldState.error?.message}
                className={phone ? undefined : 'w-[140px]'}
              >
                <Input
                  value={field.value}
                  onChangeText={(t) => field.onChange(t.replace(/\D/g, ''))}
                  invalid={!!fieldState.error}
                  keyboardType="number-pad"
                  accessibilityLabel="Order on the list"
                />
              </Field>
            )}
          />
        </View>
        <Controller
          control={control}
          name="frequency"
          render={({ field }) => (
            <Field label="Charged">
              <SegmentedControl<FeeFrequency>
                fill
                accessibilityLabel="Charged"
                value={field.value}
                onChange={field.onChange}
                segments={[
                  { value: 'monthly', label: 'Every month' },
                  { value: 'once', label: 'Once a year' },
                ]}
              />
            </Field>
          )}
        />
        <Controller
          control={control}
          name="deposit_head_id"
          render={({ field }) => (
            <Field
              label="Money goes to"
              hint="Pick one account if this fee always goes there. Otherwise the clerk picks when collecting."
            >
              <Select
                label="Money goes to"
                value={field.value}
                onChange={field.onChange}
                options={[
                  { value: 0, label: PICKED },
                  ...cashBank.map((h) => ({ value: h.id, label: h.name })),
                ]}
              />
            </Field>
          )}
        />
        <Controller
          control={control}
          name="income_head_id"
          render={({ field, fieldState }) => (
            <Field
              label="Counted as income in"
              error={fieldState.error?.message}
              hint="A new fee gets its own income account by itself."
            >
              <Select
                label="Counted as income in"
                value={field.value}
                onChange={field.onChange}
                invalid={!!fieldState.error}
                placeholder="Pick an income account"
                options={[
                  ...(editing
                    ? []
                    : [
                        {
                          value: 0,
                          label: name.trim()
                            ? `New account: ${name.trim()} Fees`
                            : 'A new account for this fee',
                        },
                      ]),
                  ...incomeHeads.map((h) => ({ value: h.id, label: h.name })),
                ]}
              />
            </Field>
          )}
        />
        <Controller
          control={control}
          name="is_waivable"
          render={({ field }) => (
            <Switch
              value={field.value}
              onChange={field.onChange}
              label="Waivers can lower this fee"
              description="Turn off for fees everyone must pay in full."
            />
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
              description="Turn off to stop charging it. Old receipts stay."
            />
          )}
        />
        {phone && editing ? (
          <DangerButton icon={Trash2} label="Delete fee" onPress={() => setDeleteTarget(editing)} />
        ) : null}
      </FinanceDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Delete ${deleteTarget?.name ?? 'this fee'}?`}
        message="A fee that has been collected can't be deleted. Turn it off instead, and its old receipts stay."
        confirmLabel={remove.isPending ? 'Deleting…' : 'Delete fee'}
        busy={remove.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
      />
    </FinancePage>
  );
}
