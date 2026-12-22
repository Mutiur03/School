/**
 * Cost Centers (mockup "Accounts and fees redesign", Cost centers): departments, projects and
 * events that vouchers can be tagged with. The empty page says they can be skipped.
 * Live data: GET/POST/PATCH/DELETE /api/cost-centers (admin, this school).
 */
import { costCenterFormSchema } from '@school/shared-schemas';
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
import { Skeleton } from '@/components/ui/states';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { useAdminMutation } from '@/features/admin/useAdminMutation';
import {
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
import { useCostCenters } from '@/features/finance/queries';
import { Card, Pill, StateMessage } from '@/features/platform/kit';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import type { CostCenter, CostCenterInput } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';

type Form = { name: string; code: string; is_active: boolean };
const EMPTY: Form = { name: '', code: '', is_active: true };

const COLS: readonly Col[] = [
  { label: 'Name', w: 50 },
  { label: 'Code', w: 22 },
  { label: 'Status', w: 20 },
  { label: '', w: 8, right: true },
];

export function CostCentersScreen() {
  const { accounts } = useApi();
  const phone = useBreakpoint() === 'mobile';
  const q = useCostCenters();
  // In use first, then the ones turned off.
  const centers = [...(q.data ?? [])].sort((a, b) => Number(b.is_active) - Number(a.is_active));
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CostCenter | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CostCenter | null>(null);
  const { control, handleSubmit, reset, setError } = useForm<Form>({ defaultValues: EMPTY });

  const save = useAdminMutation({
    mutationFn: (input: CostCenterInput) =>
      editing ? accounts.updateCostCenter(editing.id, input) : accounts.createCostCenter(input),
    invalidate: [['cost-centers']],
    success: () => (editing ? 'Cost center saved.' : 'Cost center added.'),
    failure: editing ? 'Failed to save the cost center.' : 'Failed to add the cost center.',
    onSuccess: () => setOpen(false),
  });
  const remove = useAdminMutation({
    mutationFn: (id: number) => accounts.deleteCostCenter(id),
    invalidate: [['cost-centers']],
    success: 'Cost center deleted.',
    failure: 'Failed to delete the cost center.',
    onSuccess: () => {
      setDeleteTarget(null);
      setOpen(false);
    },
  });
  const openForm = (c: CostCenter | null) => {
    setEditing(c);
    reset(c ? { name: c.name, code: c.code ?? '', is_active: c.is_active } : EMPTY);
    setOpen(true);
  };
  const submit = handleSubmit((f) => {
    const r = costCenterFormSchema.safeParse(f);
    if (!r.success) {
      for (const i of r.error.issues)
        setError(String(i.path[0]) as keyof Form, { message: i.message });
      return;
    }
    save.mutate({ name: r.data.name, code: r.data.code ?? null, is_active: r.data.is_active });
  });
  const status = (c: CostCenter) => (
    <Pill label={c.is_active ? 'In use' : 'Off'} tone={c.is_active ? 'green' : 'grey'} />
  );
  const add = (testID: string) => (
    <Button icon={Plus} label="Add cost center" onPress={() => openForm(null)} testID={testID} />
  );

  return (
    <FinancePage
      title="Cost centers"
      description="Tag income and expense by department, project or event."
      actions={add('add-cost-center')}
      fab={
        centers.length
          ? { label: 'Add cost center', onPress: () => openForm(null), testID: 'add-cost-center' }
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
            title="Couldn't load the cost centers"
            text={q.error.message}
            action={<Button label="Try again" onPress={() => void q.refetch()} />}
          />
        </Card>
      ) : q.isPending ? (
        <Card flush>
          {[0, 1, 2, 3].map((i) => (
            <View
              key={i}
              className={cn('h-14 justify-center px-5', i > 0 && 'border-t border-slate-100')}
            >
              <Skeleton height={18} />
            </View>
          ))}
        </Card>
      ) : centers.length === 0 ? (
        <Card>
          <StateMessage
            icon={Tag}
            title="You can skip this"
            text="Add cost centers only if you want to know what one department or event costs, like Science lab or Annual day."
            action={add('add-cost-center-empty')}
          />
        </Card>
      ) : phone ? (
        <Card flush testID="cost-centers">
          {centers.map((c, i) => (
            <ListRow
              key={c.id}
              first={i === 0}
              title={c.name}
              sub={c.code ?? undefined}
              right={
                c.is_active ? <Icon icon={ChevronRight} size={18} rawColor="#94a3b8" /> : status(c)
              }
              onPress={() => openForm(c)}
            />
          ))}
        </Card>
      ) : (
        <Card flush testID="cost-centers">
          <TableHead cols={COLS} />
          {centers.map((c) => (
            <TableRow
              key={c.id}
              testID="cost-centers-row"
              cols={COLS}
              onPress={() => openForm(c)}
              cells={[
                <Text
                  key="n"
                  weight="semibold"
                  numberOfLines={1}
                  className={cn('text-[14px] leading-5', !c.is_active && 'text-slate-500')}
                >
                  {c.name}
                </Text>,
                c.code ?? '–',
                status(c),
                <RowMenu
                  key="m"
                  title={c.name}
                  buttonClassName={MENU_BUTTON}
                  items={[
                    { icon: Pencil, label: 'Edit', onPress: () => openForm(c) },
                    {
                      icon: Trash2,
                      label: 'Delete cost center',
                      destructive: true,
                      onPress: () => setDeleteTarget(c),
                    },
                  ]}
                />,
              ]}
            />
          ))}
        </Card>
      )}

      <FinanceDialog
        open={open && deleteTarget === null}
        onClose={() => setOpen(false)}
        busy={save.isPending}
        width={520}
        title={editing ? 'Edit cost center' : 'Add cost center'}
        testID="cost-center-form"
        footer={
          <FormFooter
            label={editing ? 'Save changes' : 'Add cost center'}
            busy={save.isPending}
            onSubmit={() => void submit()}
            onCancel={() => setOpen(false)}
            testID="cost-center-submit"
          />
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
                  placeholder="Annual day"
                  maxLength={100}
                  accessibilityLabel="Name"
                  testID="cost-center-name"
                />
              </Field>
            )}
          />
          <Controller
            control={control}
            name="code"
            render={({ field, fieldState }) => (
              <Field
                label="Code (optional)"
                error={fieldState.error?.message}
                className={phone ? undefined : 'w-[140px]'}
              >
                <Input
                  value={field.value}
                  onChangeText={field.onChange}
                  invalid={!!fieldState.error}
                  placeholder="ANN"
                  maxLength={20}
                  accessibilityLabel="Code"
                />
              </Field>
            )}
          />
        </View>
        <Controller
          control={control}
          name="is_active"
          render={({ field }) => (
            <Switch
              value={field.value}
              onChange={field.onChange}
              label="In use"
              description="Turn off when the project ends. Old entries stay."
            />
          )}
        />
        {phone && editing ? (
          <DangerButton
            icon={Trash2}
            label="Delete cost center"
            onPress={() => setDeleteTarget(editing)}
          />
        ) : null}
      </FinanceDialog>
      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Delete ${deleteTarget?.name ?? 'this cost center'}?`}
        message="One used in vouchers can't be deleted. Turn it off instead, and its old entries stay."
        confirmLabel={remove.isPending ? 'Deleting…' : 'Delete cost center'}
        busy={remove.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
      />
    </FinancePage>
  );
}
